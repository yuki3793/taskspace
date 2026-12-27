import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-taskspace-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
if (!supabaseUrl || !serviceKey) throw new Error("Supabase server environment is incomplete");

const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
let cachedVapid: { public_key: string; private_key: string } | null = null;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function authenticatedUser(req: Request) {
  const authorization = req.headers.get("Authorization");
  if (!authorization || !anonKey) return null;
  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

async function getVapidKeys() {
  if (cachedVapid) return cachedVapid;
  const { data: existing, error: readError } = await admin
    .from("notification_vapid_keys")
    .select("public_key,private_key")
    .eq("singleton", true)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) {
    cachedVapid = existing;
    return existing;
  }

  const generated = webpush.generateVAPIDKeys();
  const { error: insertError } = await admin.from("notification_vapid_keys").insert({
    singleton: true,
    public_key: generated.publicKey,
    private_key: generated.privateKey,
  });
  if (insertError && insertError.code !== "23505") throw insertError;

  const { data: saved, error: savedError } = await admin
    .from("notification_vapid_keys")
    .select("public_key,private_key")
    .eq("singleton", true)
    .single();
  if (savedError || !saved) throw savedError || new Error("Unable to persist VAPID keys");
  cachedVapid = saved;
  return saved;
}

async function sendPendingDeliveries(newNotifications: any[] = []) {
  const userIds = [...new Set(newNotifications.map((item) => item.user_id))];
  if (userIds.length) {
    const { data: subscriptions, error: subError } = await admin
      .from("push_subscriptions")
      .select("id,user_id")
      .in("user_id", userIds);
    if (subError) throw subError;

    const deliveryRows: any[] = [];
    for (const notification of newNotifications) {
      const matching = (subscriptions || []).filter((sub) => sub.user_id === notification.user_id);
      if (!matching.length) {
        await admin.from("app_notifications").update({ push_sent_at: new Date().toISOString() }).eq("id", notification.id);
        continue;
      }
      for (const sub of matching) deliveryRows.push({ notification_id: notification.id, subscription_id: sub.id });
    }
    if (deliveryRows.length) {
      const { error } = await admin.from("notification_push_deliveries")
        .upsert(deliveryRows, { onConflict: "notification_id,subscription_id", ignoreDuplicates: true });
      if (error) throw error;
    }
  }

  const { data: pending, error: pendingError } = await admin
    .from("notification_push_deliveries")
    .select("id,notification_id,subscription_id,attempts")
    .eq("status", "pending")
    .order("updated_at", { ascending: true })
    .limit(250);
  if (pendingError) throw pendingError;
  if (!pending?.length) return { sent: 0, pending: 0 };

  const notificationIds = [...new Set(pending.map((row) => row.notification_id))];
  const subscriptionIds = [...new Set(pending.map((row) => row.subscription_id))];
  const [notificationResult, subscriptionResult, vapid] = await Promise.all([
    admin.from("app_notifications").select("id,title,body,task_id").in("id", notificationIds),
    admin.from("push_subscriptions").select("id,endpoint,p256dh,auth").in("id", subscriptionIds),
    getVapidKeys(),
  ]);
  if (notificationResult.error) throw notificationResult.error;
  if (subscriptionResult.error) throw subscriptionResult.error;
  const notifications = new Map((notificationResult.data || []).map((row) => [row.id, row]));
  const subscriptions = new Map((subscriptionResult.data || []).map((row) => [row.id, row]));
  webpush.setVapidDetails("https://taskspace-two.vercel.app", vapid.public_key, vapid.private_key);

  let sent = 0;
  for (const delivery of pending) {
    const notification = notifications.get(delivery.notification_id);
    const subscription = subscriptions.get(delivery.subscription_id);
    if (!notification || !subscription) {
      await admin.from("notification_push_deliveries").delete().eq("id", delivery.id);
      continue;
    }
    const payload = JSON.stringify({
      id: notification.id,
      tag: 'taskspace-push-' + notification.id,
      title: notification.title,
      body: notification.body,
      taskId: notification.task_id,
      url: notification.task_id ? "/notifications.html?task=" + encodeURIComponent(notification.task_id) : "/notifications.html",
    });
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload, { TTL: 3600 });
      await admin.from("notification_push_deliveries").update({
        status: "sent",
        attempts: Number(delivery.attempts || 0) + 1,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      }).eq("id", delivery.id);
      sent++;
    } catch (error) {
      const statusCode = Number((error as any)?.statusCode || 0);
      if (statusCode === 404 || statusCode === 410) {
        await admin.from("push_subscriptions").delete().eq("id", subscription.id);
      } else {
        await admin.from("notification_push_deliveries").update({
          attempts: Number(delivery.attempts || 0) + 1,
          last_error: String((error as any)?.message || error).slice(0, 500),
          updated_at: new Date().toISOString(),
        }).eq("id", delivery.id);
      }
    }
  }

  const affectedIds = [...new Set(pending.map((row) => row.notification_id))];
  for (const id of affectedIds) {
    const { count, error } = await admin.from("notification_push_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("notification_id", id)
      .eq("status", "pending");
    if (!error && count === 0) {
      await admin.from("app_notifications").update({ push_sent_at: new Date().toISOString() }).eq("id", id);
    }
  }
  return { sent, pending: pending.length };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const action = String(body?.action || "");

  try {
    if (action === "process_due") {
      const { data: expectedSecret, error: secretError } = await admin.rpc("get_taskspace_cron_secret");
      if (secretError || !expectedSecret || req.headers.get("x-taskspace-cron-secret") !== expectedSecret) {
        return json({ error: "Unauthorized scheduler request" }, 401);
      }
      const { data: due, error } = await admin.rpc("claim_due_task_notifications");
      if (error) throw error;
      const result = await sendPendingDeliveries(due || []);
      return json({ ok: true, created: due?.length || 0, ...result });
    }

    const user = await authenticatedUser(req);
    if (!user) return json({ error: "Authentication required" }, 401);

    if (action === "public_key") {
      const keys = await getVapidKeys();
      return json({ publicKey: keys.public_key });
    }

    if (action === "subscribe") {
      const subscription = body?.subscription;
      const endpoint = String(subscription?.endpoint || "");
      const p256dh = String(subscription?.keys?.p256dh || "");
      const auth = String(subscription?.keys?.auth || "");
      if (!endpoint.startsWith("https://") || !p256dh || !auth) return json({ error: "Invalid push subscription" }, 400);
      const { error } = await admin.from("push_subscriptions").upsert({
        user_id: user.id,
        endpoint,
        p256dh,
        auth,
        expiration_time: subscription.expirationTime ?? null,
        device_label: String(req.headers.get("user-agent") || "Browser").slice(0, 160),
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "unsubscribe") {
      const endpoint = String(body?.endpoint || "");
      if (!endpoint.startsWith("https://")) return json({ error: "Invalid endpoint" }, 400);
      const { error } = await admin.from("push_subscriptions").delete().eq("user_id", user.id).eq("endpoint", endpoint);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "send_test") {
      const { count, error: countError } = await admin.from("push_subscriptions")
        .select("id", { count: "exact", head: true }).eq("user_id", user.id);
      if (countError) throw countError;
      if (!count) return json({ error: "อุปกรณ์นี้ยังไม่ได้เปิดใช้งาน Push" }, 409);
      const { data: notification, error } = await admin.from("app_notifications").insert({
        user_id: user.id,
        event_key: "push-test:" + crypto.randomUUID(),
        title: "Taskspace — ทดสอบ Push",
        body: "ระบบ Push Notification เชื่อมต่อสำเร็จ",
      }).select("id,user_id,title,body,task_id").single();
      if (error) throw error;
      const result = await sendPendingDeliveries([notification]);
      return json({ ok: true, ...result });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("Taskspace notification function error:", error);
    return json({ error: String((error as any)?.message || error) }, 500);
  }
});
