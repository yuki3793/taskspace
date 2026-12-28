// Public browser configuration only. Never place a Supabase secret/service-role key here.
(function(){
  if(!window.supabase||typeof window.supabase.createClient!=='function'){
    console.error('Supabase JS SDK failed to load.');
    return;
  }
  window.taskspaceSupabase=window.supabase.createClient(
    'https://trydszsczfelnjskmvms.supabase.co',
    'sb_publishable_gYSuzLqXB9TAmEyCSmYRjQ_gWGs8MFl',
    {auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}}
  );
})();