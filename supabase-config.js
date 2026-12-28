// Public browser configuration only. Never place a Supabase secret/service-role key here.
(function(){
  if(!window.supabase||typeof window.supabase.createClient!=='function'){
    console.error('Supabase JS SDK failed to load.');
    return;
  }
  window.taskspaceSupabase=window.supabase.createClient(
    'https://vyzaxbkmisdchidaoolp.supabase.co',
    'sb_publishable_qh6V-ON6QOAqQ9SAnZuUDw_dZ9kcFE_',
    {auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}}
  );
})();