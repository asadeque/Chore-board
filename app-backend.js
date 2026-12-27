(() => {
  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const $ = id => document.getElementById(id);
  let me, house, ready;
  const loggedIn = new Promise(r => ready = r);
  const check = r => { if (r.error) throw r.error; return r.data; };

  async function enter() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return show("auth");
    const rows = check(await sb.from("household_members").select("*"));
    me = rows.find(r => r.user_id === session.user.id);
    if (!me) return show("join");
    house = check(await sb.from("households").select("*").single());
    show();
    $("invite").hidden = false;
    ready();
  }
  function show(which) {
    $("auth").hidden = which !== "auth";
    $("join").hidden = which !== "join";
  }
  const fail = e => $("err").textContent = e.message;
  async function login(signup) {
    const c = { email: $("email").value.trim(), password: $("pw").value };
    try {
      check(await (signup ? sb.auth.signUp(c) : sb.auth.signInWithPassword(c)));
      $("err").textContent = "";
      await enter();
    } catch (e) { fail(e); }
  }
  $("in").onclick = () => login(false);
  $("up").onclick = () => login(true);
  $("go").onclick = async () => {
    const name = $("name").value.trim();
    if (!name) return fail({ message: "Enter your name" });
    try {
      check(await sb.rpc("join_household", { invite: $("code").value, display_name: name }));
      await enter();
    } catch (e) { fail(e); }
  };
  $("invite").onclick = () => prompt("Send this invite code to your household", house.code);
  $("out").onclick = async () => { await sb.auth.signOut(); location.reload(); };

  const subs = [];
  async function load(s) {
    const r = await sb.from("docs").select("id,data").eq("coll", s.coll);
    r.error ? s.err(r.error) : s.cb({ docs: r.data });
  }
  const refresh = coll => subs.filter(s => !coll || s.coll === coll).forEach(load);
  let channel;
  const db = { collection: coll => ({
    doc: id => {
      const key = () => ({ household: house.id, coll, id });
      return {
        async set(data) { check(await sb.from("docs").upsert({ ...key(), data })); refresh(coll); },
        async update(patch) { check(await sb.rpc("merge_doc", { c: coll, doc_id: id, patch })); refresh(coll); },
        async delete() { check(await sb.from("docs").delete().match(key())); refresh(coll); }
      };
    },
    onSnapshot(cb, err) {
      const s = { coll, cb, err }; subs.push(s); load(s);
      channel ||= sb.channel("docs").on("postgres_changes",
        { event: "*", schema: "public", table: "docs" }, () => refresh()).subscribe();
    }
  }) };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });

  const user = {
    id: async () => me.user_id,
    me: async () => ({ name: me.name }),
    profiles: async () => Object.fromEntries(
      check(await sb.from("household_members").select("*")).map(r => [r.user_id, { name: r.name }]))
  };
  const downloads = { async save({ filename, data }) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: "text/calendar" }));
    a.download = filename; a.click();
  } };
  window.claude = { use: async n => { await loggedIn; return { db, user, downloads }[n]; } };
  enter().catch(e => { show("auth"); fail(e); });
})();
