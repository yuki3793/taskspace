import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
const SITE_URL = Deno.env.get("TASKSPACE_SITE_URL") ?? "https://taskspace-two.vercel.app";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isExistingUserError(error: { message?: string; code?: string }) {
  const message = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return ["already registered", "already exists", "user_already_exists", "email_exists"].some((part) => message.includes(part));
}

async function canManageProject(admin: ReturnType<typeof createClient>, projectId: string, userId: string) {
  const { data: project, error } = await admin
    .from("projects")
    .select("id,created_by,workspace_id")
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!project) return false;
  if (project.created_by === userId) return true;

  const { data: workspaceRole, error: workspaceError } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", project.workspace_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (workspaceError) throw workspaceError;
  if (workspaceRole && ["owner", "admin"].includes(workspaceRole.role)) return true;

  const { data: projectRole, error: projectError } = await admin
    .from("project_members")
    .select("role")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (projectError) throw projectError;
  return ["owner", "admin"].includes(projectRole?.role ?? "");
}

async function canViewProject(admin: ReturnType<typeof createClient>, projectId: string, userId: string) {
  const { data: project, error } = await admin
    .from("projects")
    .select("id,created_by,workspace_id")
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!project) return false;
  if (project.created_by === userId) return true;

  const [{ data: workspaceMember, error: workspaceError }, { data: projectMember, error: projectError }] = await Promise.all([
    admin.from("workspace_members").select("user_id").eq("workspace_id", project.workspace_id).eq("user_id", userId).maybeSingle(),
    admin.from("project_members").select("user_id").eq("project_id", projectId).eq("user_id", userId).maybeSingle(),
  ]);
  if (workspaceError) throw workspaceError;
  if (projectError) throw projectError;
  return Boolean(workspaceMember || projectMember);
}

async function queueProjectInvitationNotification(
  admin: ReturnType<typeof createClient>,
  recipientId: string,
  invitationId: string,
  projectName: string,
  inviterName: string,
  role: string,
) {
  const eventKey = `project-invite:${invitationId}`;
  const { error: notificationError } = await admin
    .from("app_notifications")
    .upsert({
      user_id: recipientId,
      event_key: eventKey,
      title: `คำเชิญเข้าร่วมโปรเจกต์: ${projectName}`,
      body: `${inviterName} เชิญคุณเข้าร่วมในบทบาท${role === "admin" ? "หัวหน้าคุมงาน" : "สมาชิก"}`,
    }, { onConflict: "user_id,event_key", ignoreDuplicates: true });
  if (notificationError) throw notificationError;

  const { data: notification, error: savedError } = await admin
    .from("app_notifications")
    .select("id")
    .eq("user_id", recipientId)
    .eq("event_key", eventKey)
    .single();
  if (savedError) throw savedError;

  const { data: subscriptions, error: subscriptionError } = await admin
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", recipientId);
  if (subscriptionError) throw subscriptionError;

  if (subscriptions?.length) {
    const deliveries = subscriptions.map((subscription) => ({
      notification_id: notification.id,
      subscription_id: subscription.id,
    }));
    const { error: deliveryError } = await admin
      .from("notification_push_deliveries")
      .upsert(deliveries, {
        onConflict: "notification_id,subscription_id",
        ignoreDuplicates: true,
      });
    if (deliveryError) throw deliveryError;
  }
}

async function queueAcceptedEmailInvitationNotification(
  admin: ReturnType<typeof createClient>,
  user: { id: string; email?: string },
  invitation: { id: string; project_id: string; invited_by: string; role: string },
) {
  const [{ data: project, error: projectError }, { data: inviterProfile, error: profileError }, { data: inviterUser, error: inviterError }] = await Promise.all([
    admin.from("projects").select("name").eq("id", invitation.project_id).maybeSingle(),
    admin.from("profiles").select("display_name").eq("id", invitation.invited_by).maybeSingle(),
    admin.auth.admin.getUserById(invitation.invited_by),
  ]);
  if (projectError) throw projectError;
  if (profileError) throw profileError;
  if (inviterError) throw inviterError;
  await queueProjectInvitationNotification(
    admin,
    user.id,
    invitation.id,
    project?.name ?? "โปรเจกต์",
    inviterProfile?.display_name || inviterUser?.user?.email || "สมาชิก",
    invitation.role,
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "กรุณาเข้าสู่ระบบก่อน" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(authorization.slice(7));
    if (userError || !userData.user?.id || !userData.user.email) {
      return json({ error: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" }, 401);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const user = userData.user;
    const body = await req.json();
    const action = String(body.action ?? "");
    const projectId = String(body.projectId ?? "");

    if (action === "my_invitations") {
      const { data: invitations, error: invitationError } = await admin
        .from("project_invitations")
        .select("id,project_id,role,invited_by,expires_at,created_at")
        .eq("email", user.email.toLowerCase())
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });
      if (invitationError) throw invitationError;
      const result = await Promise.all((invitations ?? []).map(async (invitation) => {
        const [{ data: project, error: projectError }, { data: inviterProfile, error: inviterProfileError }, { data: inviterUser }] = await Promise.all([
          admin.from("projects").select("name").eq("id", invitation.project_id).is("deleted_at", null).maybeSingle(),
          admin.from("profiles").select("display_name").eq("id", invitation.invited_by).maybeSingle(),
          admin.auth.admin.getUserById(invitation.invited_by),
        ]);
        if (projectError) throw projectError;
        if (inviterProfileError) throw inviterProfileError;
        return { id: invitation.id, projectId: invitation.project_id, projectName: project?.name ?? "โปรเจกต์", role: invitation.role, inviterName: inviterProfile?.display_name || inviterUser?.user?.email || "สมาชิก", expires_at: invitation.expires_at, created_at: invitation.created_at };
      }));

      // Materialize each invitation in the shared deadline-reminder inbox and push queue.
      for (const invitation of result) {
        await queueProjectInvitationNotification(
          admin,
          user.id,
          invitation.id,
          invitation.projectName,
          invitation.inviterName,
          invitation.role,
        );
      }

      return json({ ok: true, invitations: result });
    }

    if (action === "accept_pending") {
      const invitationId = String(body.invitationId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(invitationId)) return json({ error: "รหัสคำเชิญไม่ถูกต้อง" }, 400);
      const { data: invitation, error: invitationError } = await admin
        .from("project_invitations")
.select("id,project_id,token_hash,email,status,expires_at,invited_by,role")
        .eq("id", invitationId)
        .eq("email", user.email.toLowerCase())
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (invitationError) throw invitationError;
      if (!invitation) return json({ error: "ไม่พบคำเชิญที่ยังใช้งานได้สำหรับบัญชีนี้" }, 404);
      await queueAcceptedEmailInvitationNotification(admin, user, invitation);
      const { data: acceptedProjectId, error: acceptError } = await userClient.rpc("accept_project_invitation", { _token_hash: invitation.token_hash });
      if (acceptError) return json({ error: acceptError.message }, 400);
      return json({ ok: true, projectId: acceptedProjectId });
    }

    if (action === "accept_link") {
      const token = String(body.token ?? "");
      if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "ลิงก์เชิญไม่ถูกต้อง" }, 400);
      const { data, error } = await userClient.rpc("accept_project_invite_link", { _token_hash: await sha256(token) });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, projectId: data });
    }

    if (action === "accept") {
      const token = String(body.token ?? "");
      if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "ลิงก์คำเชิญไม่ถูกต้อง" }, 400);
      const tokenHash = await sha256(token);
      const { data: invitation, error: invitationLookupError } = await admin
        .from("project_invitations")
        .select("id,project_id,invited_by,role")
        .eq("token_hash", tokenHash)
        .eq("email", user.email.toLowerCase())
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (invitationLookupError) throw invitationLookupError;
      if (invitation) await queueAcceptedEmailInvitationNotification(admin, user, invitation);
      const { data, error } = await userClient.rpc("accept_project_invitation", { _token_hash: tokenHash });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, projectId: data });
    }

    if (!/^[0-9a-f-]{36}$/i.test(projectId)) return json({ error: "รหัสโปรเจกต์ไม่ถูกต้อง" }, 400);

    if (action === "get_project") {
      if (!(await canViewProject(admin, projectId, user.id))) {
        return json({ error: "คุณไม่มีสิทธิ์เข้าถึงโปรเจกต์นี้" }, 403);
      }
      const { data: project, error: projectError } = await admin
        .from("projects").select("id,name,description,due_date,created_by")
        .eq("id", projectId).is("deleted_at", null).maybeSingle();
      if (projectError) throw projectError;
      if (!project) return json({ error: "ไม่พบโปรเจกต์หรือโปรเจกต์ถูกลบแล้ว" }, 404);
      return json({ ok: true, project });
    }

    if (action === "list") {
      const canView = await canViewProject(admin, projectId, user.id);
      if (!canView) return json({ error: "คุณไม่มีสิทธิ์ดูสมาชิกโปรเจกต์นี้" }, 403);
      const canManage = await canManageProject(admin, projectId, user.id);
      const { data: projectMeta, error: projectMetaError } = await admin
        .from("projects")
        .select("created_by")
        .eq("id", projectId)
        .single();
      if (projectMetaError) throw projectMetaError;
      const { data: members, error: membersError } = await admin
        .from("project_members")
        .select("project_id,user_id,email,role,joined_at,profiles(display_name,avatar_url)")
        .eq("project_id", projectId)
        .order("joined_at", { ascending: true });
      if (membersError) throw membersError;

      let invitations: unknown[] = [];
      let inviteLinks: unknown[] = [];
      if (canManage) {
        const [{ data: invitationRows, error: invitationError }, { data: linkRows, error: linkError }] = await Promise.all([
          admin.from("project_invitations")
            .select("id,email,role,status,expires_at,created_at")
            .eq("project_id", projectId)
            .eq("status", "pending")
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false }),
          admin.from("project_invite_links")
            .select("id,max_uses,uses_count,expires_at,created_at,status")
            .eq("project_id", projectId)
            .eq("status", "active")
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false }),
        ]);
        if (invitationError) throw invitationError;
        if (linkError) throw linkError;
        invitations = invitationRows ?? [];
        inviteLinks = linkRows ?? [];
      }
      const memberList = (members ?? []).map((member) => ({
        id: member.user_id,
        userId: member.user_id,
        email: member.email ?? "",
        name: member.profiles?.display_name || member.email || "สมาชิก",
        avatarUrl: member.profiles?.avatar_url ?? null,
        role: member.role,
        isPrimaryOwner: member.user_id === projectMeta.created_by,
        joinedAt: member.joined_at,
      }));
      if (!memberList.some((member) => member.userId === projectMeta.created_by)) {
        const [{ data: ownerResult }, { data: ownerProfile }] = await Promise.all([
          admin.auth.admin.getUserById(projectMeta.created_by),
          admin.from("profiles").select("display_name,avatar_url").eq("id", projectMeta.created_by).maybeSingle(),
        ]);
        memberList.unshift({
          id: projectMeta.created_by,
          userId: projectMeta.created_by,
          email: ownerResult?.user?.email ?? "",
          name: ownerProfile?.display_name || ownerResult?.user?.email || "เจ้าของโปรเจกต์",
          avatarUrl: ownerProfile?.avatar_url ?? null,
          role: "owner",
          isPrimaryOwner: true,
          joinedAt: null,
        });
      }

      return json({
        ok: true,
        canManage,
        isOwner: projectMeta.created_by === user.id,
        members: memberList,
        invitations,
        inviteLinks,
      });
    }

    if (action === "create_link") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่สร้างลิงก์เชิญได้" }, 403);
      }
      const maxUses = Number(body.maxUses ?? 1);
      const expiresInDays = Number(body.expiresInDays ?? 7);
      if (![1, 5, 10, 25].includes(maxUses)) return json({ error: "จำนวนการใช้ลิงก์ไม่ถูกต้อง" }, 400);
      if (![1, 7, 30].includes(expiresInDays)) return json({ error: "ระยะเวลาหมดอายุไม่ถูกต้อง" }, 400);

      const token = newToken();
      const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
      const { data: inviteLink, error: linkError } = await admin
        .from("project_invite_links")
        .insert({
          project_id: projectId,
          created_by: user.id,
          token_hash: await sha256(token),
          role: "member",
          max_uses: maxUses,
          expires_at: expiresAt,
        })
        .select("id,max_uses,uses_count,expires_at,created_at,status")
        .single();
      if (linkError) throw linkError;

      const inviteUrl = new URL("/index.html", SITE_URL);
      inviteUrl.searchParams.set("invite_link", token);
      return json({ ok: true, inviteLink, inviteUrl: inviteUrl.toString() });
    }

    if (action === "revoke_link") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่ยกเลิกลิงก์เชิญได้" }, 403);
      }
      const linkId = String(body.linkId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(linkId)) return json({ error: "รหัสลิงก์ไม่ถูกต้อง" }, 400);
      const { data, error } = await admin
        .from("project_invite_links")
        .update({ status: "revoked", revoked_at: new Date().toISOString() })
        .eq("id", linkId)
        .eq("project_id", projectId)
        .eq("status", "active")
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) return json({ error: "ไม่พบลิงก์ที่ยังใช้งานได้" }, 404);
      return json({ ok: true });
    }

    if (action === "invite") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่เชิญสมาชิกได้" }, 403);
      }
      const email = String(body.email ?? "").trim().toLowerCase();
      const role = body.role === "admin" ? "admin" : "member";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, 400);
      if (email === user.email.toLowerCase()) return json({ error: "ไม่สามารถเชิญอีเมลของบัญชีตัวเองได้" }, 400);

      const { data: existingMember, error: memberError } = await admin
        .from("project_members")
        .select("user_id")
        .eq("project_id", projectId)
        .eq("email", email)
        .maybeSingle();
      if (memberError) throw memberError;
      if (existingMember) return json({ error: "อีเมลนี้เป็นสมาชิกโปรเจกต์อยู่แล้ว" }, 409);

      const { data: oldInvite, error: oldInviteError } = await admin
        .from("project_invitations")
        .select("id")
        .eq("project_id", projectId)
        .eq("email", email)
        .eq("status", "pending")
        .maybeSingle();
      if (oldInviteError) throw oldInviteError;
      if (oldInvite) {
        const { error } = await admin.from("project_invitations").update({ status: "revoked" }).eq("id", oldInvite.id);
        if (error) throw error;
      }

      const token = newToken();
      const { data: invitation, error: insertError } = await admin
        .from("project_invitations")
        .insert({
          project_id: projectId,
          email,
          role,
          invited_by: user.id,
          token_hash: await sha256(token),
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single();
      if (insertError) throw insertError;

      const origin = req.headers.get("Origin") ?? "";
      const allowedOrigins = new Set([SITE_URL, "http://127.0.0.1:5500", "http://localhost:5500"]);
      const redirectOrigin = allowedOrigins.has(origin) ? origin : SITE_URL;
      const redirectTo = `${redirectOrigin}/index.html?invite=${encodeURIComponent(token)}`;

      let delivery: "invite" | "magic_link" = "invite";
      const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
        data: { taskspace_invitation_id: invitation.id },
      });
      let emailSent = true;
      let emailError: string | null = null;
      if (inviteError) {
        if (isExistingUserError(inviteError)) {
          const publicClient = createClient(SUPABASE_URL, ANON_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error: otpError } = await publicClient.auth.signInWithOtp({
            email,
            options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
          });
          if (otpError) {
            // Keep the invitation pending; the recipient can still accept it in Taskspace.
            delivery = "in_app";
            emailSent = false;
            emailError = otpError.message;
          } else {
            delivery = "magic_link";
          }
        } else {
          // Mail delivery failures, including Auth email rate limits, must not destroy the invitation.
          delivery = "in_app";
          emailSent = false;
          emailError = inviteError.message;
        }
      }

      // If the invitee already has a Taskspace account, enqueue the alert immediately.
      // The cron sender delivers Push even when their browser is currently closed.
      let invitee: { id: string } | null = null;
      for (let page = 1; page <= 10 && !invitee; page++) {
        const { data: usersPage, error: usersError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (usersError) throw usersError;
        invitee = usersPage.users.find((candidate) => candidate.email?.toLowerCase() === email) ?? null;
        if (usersPage.users.length < 1000) break;
      }
      if (invitee) {
        const [{ data: projectInfo, error: projectInfoError }, { data: inviterProfile, error: inviterProfileError }] = await Promise.all([
          admin.from("projects").select("name").eq("id", projectId).single(),
          admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
        ]);
        if (projectInfoError) throw projectInfoError;
        if (inviterProfileError) throw inviterProfileError;
        await queueProjectInvitationNotification(
          admin,
          invitee.id,
          invitation.id,
          projectInfo.name,
          inviterProfile?.display_name || user.email,
          role,
        );
      }

      return json({
        ok: true,
        email,
        delivery,
        emailSent,
        emailError,
        invitationId: invitation.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });
    }

    if (action === "update_role") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น" }, 403);
      }
      const memberId = String(body.userId ?? "");
      const role = String(body.role ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(memberId) || !["owner", "admin", "member"].includes(role)) {
        return json({ error: "ข้อมูลบทบาทสมาชิกไม่ถูกต้อง" }, 400);
      }
      if (memberId === user.id) {
        return json({ error: "ไม่สามารถเปลี่ยนบทบาทของบัญชีตัวเองได้" }, 400);
      }

      const { data: project, error: projectError } = await admin
        .from("projects").select("created_by,workspace_id").eq("id", projectId).maybeSingle();
      if (projectError) throw projectError;
      if (!project) return json({ error: "ไม่พบโปรเจกต์นี้" }, 404);
      const isPrimaryOwner = project.created_by === user.id;
      const { data: workspaceRole, error: workspaceError } = await admin
        .from("workspace_members").select("role").eq("workspace_id", project.workspace_id)
        .eq("user_id", user.id).maybeSingle();
      if (workspaceError) throw workspaceError;
      const isWorkspaceManager = ["owner", "admin"].includes(workspaceRole?.role ?? "");

      const { data: member, error: memberError } = await admin
        .from("project_members").select("role").eq("project_id", projectId).eq("user_id", memberId).maybeSingle();
      if (memberError) throw memberError;
      if (!member || memberId === project.created_by) {
        return json({ error: "ไม่พบสมาชิกหรือไม่สามารถเปลี่ยนบทบาทเจ้าของหลักได้" }, 404);
      }
      if (member.role === "owner" && !isPrimaryOwner) {
        return json({ error: "เฉพาะเจ้าของหลักเท่านั้นที่เปลี่ยนบทบาทเจ้าของร่วมได้" }, 403);
      }
      if (role === "owner" && !isPrimaryOwner) {
        return json({ error: "เฉพาะเจ้าของหลักเท่านั้นที่แต่งตั้งเจ้าของร่วมได้" }, 403);
      }
      if (role === "admin" && !isPrimaryOwner && !isWorkspaceManager) {
        return json({ error: "เฉพาะเจ้าของหลักหรือผู้ดูแล Workspace เท่านั้นที่แต่งตั้งหัวหน้าคุมงานได้" }, 403);
      }

      const { error: updateError } = await admin.rpc("taskspace_update_project_member_role", {
        _project_id: projectId,
        _user_id: memberId,
        _role: role,
      });
      if (updateError) throw updateError;
      return json({ ok: true, role });
    }

    if (action === "rename_project") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้นที่แก้ไขชื่อได้" }, 403);
      }
      const name = String(body.name ?? "").trim();
      if (!name || name.length > 60) {
        return json({ error: "ชื่อโปรเจกต์ต้องมีความยาว 1–60 ตัวอักษร" }, 400);
      }
      const { error: renameError } = await admin.rpc("taskspace_rename_project", {
        _project_id: projectId,
        _name: name,
      });
      if (renameError) throw renameError;
      return json({ ok: true, name });
    }

    if (action === "remove") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น" }, 403);
      }
      const memberId = String(body.userId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(memberId) || memberId === user.id) {
        return json({ error: "ไม่สามารถนำสมาชิกนี้ออกได้" }, 400);
      }
      const { data: member, error: memberError } = await admin
        .from("project_members")
        .select("role")
        .eq("project_id", projectId)
        .eq("user_id", memberId)
        .maybeSingle();
      if (memberError) throw memberError;
      if (!member || member.role === "owner") return json({ error: "ไม่พบสมาชิกหรือไม่สามารถนำเจ้าของออกได้" }, 404);
      const { error } = await admin.from("project_members").delete().eq("project_id", projectId).eq("user_id", memberId);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "revoke") {
      if (!(await canManageProject(admin, projectId, user.id))) {
        return json({ error: "เฉพาะเจ้าของหรือผู้ดูแลโปรเจกต์เท่านั้น" }, 403);
      }
      const invitationId = String(body.invitationId ?? "");
      const { error } = await admin
        .from("project_invitations")
        .update({ status: "revoked" })
        .eq("id", invitationId)
        .eq("project_id", projectId)
        .eq("status", "pending");
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("project-invitations:", error);
    return json({ error: error instanceof Error ? error.message : "เกิดข้อผิดพลาดของเซิร์ฟเวอร์" }, 500);
  }
});
