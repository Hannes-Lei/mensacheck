import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { supabase } from "./supabase.js";
import { dishKey, friendlyError, BADGES, computeStats } from "./helpers.js";
import { styles, globalCss, C, Avatar } from "./ui.jsx";
import AuthSheet, { NewPasswordSheet } from "./AuthSheet.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import Skyline from "./Skyline.jsx";
import TodayTab from "./TodayTab.jsx";
import RankingTab from "./RankingTab.jsx";
import ProfileTab from "./ProfileTab.jsx";
import { LegalSheet, LegalLinks } from "./Legal.jsx";
import FriendsTab from "./FriendsTab.jsx";
import Celebration from "./Celebration.jsx";
import { pushSignOut } from "./Push.jsx";
import { usePolling } from "./usePolling.js";
import { WrappedBanner } from "./Wrapped.jsx";

// ============================================================================
// Schmausi (früher MensaCheck) Leipzig – Version 6: Freundesgruppen, Reaktionen, halbe Sterne
// ----------------------------------------------------------------------------
// Diese Datei ist der "Rahmen" der App: Kopfzeile, Navigation unten,
// Anmeldung und alles, was mehrere Ansichten gemeinsam brauchen.
// Die eigentlichen Ansichten stehen in TodayTab, FriendsTab, RankingTab
// und ProfileTab.
// ============================================================================

const STORAGE_KEY = "mensacheck-mensa";
const THEME_KEY = "mensacheck-design";

function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; } catch { return "light"; }
}

function loadSavedCanteen() {
  try { return Number(localStorage.getItem(STORAGE_KEY)) || null; } catch { return null; }
}
function saveCanteen(id) {
  try { localStorage.setItem(STORAGE_KEY, String(id)); } catch { /* egal */ }
}

const TABS = [
  { id: "today", label: "Heute", icon: "🍽️" },
  { id: "friends", label: "Freunde", icon: "👥" },
  { id: "ranking", label: "Rangliste", icon: "🏆" },
  { id: "me", label: "Ich", icon: "👤" },
];

// Ist gerade ein Textfeld aktiv (Tastatur offen)? Dann wird die untere Leiste
// ausgeblendet – auf dem iPhone rutscht sie sonst über die Tastatur (Hannes, 19.12.).
const isTextField = (el) => !!el && (el.tagName === "TEXTAREA" || el.isContentEditable
  || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "submit", "file", "color"].includes(el.type)));
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => setOpen(isTextField(document.activeElement));
    // kurz warten: beim Wechsel zwischen zwei Feldern kommt erst focusout, dann focusin
    const later = () => setTimeout(check, 50);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => { document.removeEventListener("focusin", check); document.removeEventListener("focusout", later); };
  }, []);
  return open;
}

export default function MensaCheck() {
  const keyboardOpen = useKeyboardOpen();
  const [tab, setTab] = useState("today");
  const [canteens, setCanteens] = useState([]);
  const [canteenId, setCanteenId] = useState(loadSavedCanteen() || 63);

  const [session, setSession] = useState(null);
  const [legal, setLegal] = useState(null); // impressum | datenschutz | regeln
  const [username, setUsername] = useState(null);
  const [avatarPath, setAvatarPath] = useState(null); // eigenes Profilbild
  const [noTextLimit, setNoTextLimit] = useState(false); // Konto ohne Zeichen-Grenze?
  const [showAuth, setShowAuth] = useState(false);
  const [favoritesList, setFavoritesList] = useState([]);
  const [toast, setToast] = useState(null);
  const [recovery, setRecovery] = useState(false);   // „Neues Passwort“-Fenster
  const [theme, setTheme] = useState(loadTheme); // light | dark
  const [celebrate, setCelebrate] = useState([]); // neu freigeschaltete Abzeichen
  const [openWrapped, setOpenWrapped] = useState(null); // Wrapped vom Hinweis aus öffnen: { kind, n }

  // Freundesgruppen
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState([]); // { group_id, user_id, username }
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [invite, setInvite] = useState(null); // Einladung per Link: { code, name, members }
  const [pendingCode, setPendingCode] = useState(() => {
    try {
      const code = new URLSearchParams(window.location.search).get("gruppe");
      return code ? code.trim().toUpperCase() : null;
    } catch { return null; }
  });

  const userId = session?.user?.id || null;

  // Design anwenden und merken
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    // Browserleiste (z.B. Safari auf dem iPad) in der Farbe des App-Hintergrunds, damit kein farbiger Streifen oben entsteht
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#1C1915" : "#FFF4DF");
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* egal */ }
  }, [theme]);

  // Aus einer Push-Nachricht geöffnet (?tab=me, ?mensa=63, ?sitzplan=63, ?wrapped=monat)
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const mensa = Number(q.get("mensa"));
      if (q.get("wrapped")) { setTab("me"); setOpenWrapped({ kind: "month", n: 1 }); } // „Dein Wrapped ist da!“
      else if (q.get("tab") === "me") setTab("me");
      else if (q.get("sitzplan")) setTab("friends");
      else if (mensa) { setCanteenId(mensa); setTab("today"); }
      if (q.has("tab") || q.has("mensa") || q.has("sitzplan") || q.has("wrapped")) window.history.replaceState(null, "", window.location.pathname);
    } catch { /* egal */ }
  }, []);

  // Einladungslink (?gruppe=CODE): Adresse aufräumen und zu "Freunde" wechseln
  useEffect(() => {
    if (!pendingCode) return;
    setTab("friends");
    try { window.history.replaceState(null, "", window.location.pathname); } catch { /* egal */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Anmeldestatus beobachten
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") { setShowAuth(false); setRecovery(true); }   // kommt über den Link aus der Mail
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Nutzername und Lieblingsgerichte laden
  useEffect(() => {
    if (!userId) {
      setUsername(null);
      setAvatarPath(null);
      setNoTextLimit(false);
      setFavoritesList([]);
      return;
    }
    supabase.from("profiles").select("username, avatar_path").eq("id", userId).single()
      .then(({ data }) => { setUsername(data?.username || null); setAvatarPath(data?.avatar_path || null); });
    supabase.rpc("has_no_text_limit").then(({ data }) => setNoTextLimit(data === true));
    supabase.from("favorites").select("canteen_id, meal_name, created_at")
      .eq("user_id", userId).order("created_at", { ascending: false })
      .then(({ data }) => setFavoritesList(data || []));
  }, [userId]);

  // ---- Freundesgruppen laden ---------------------------------------------
  const reloadGroups = useCallback(async () => {
    if (!userId) { setGroups([]); setMembers([]); setGroupsLoaded(false); return; }
    const [{ data: g }, { data: m }] = await Promise.all([
      supabase.from("groups").select("id, name, code, created_by, created_at").order("created_at"),
      supabase.from("group_members").select("group_id, user_id, joined_at, profiles(username, avatar_path)").order("joined_at"),
    ]);
    setGroups(g || []);
    setMembers((m || []).map((r) => ({
      group_id: r.group_id, user_id: r.user_id,
      username: r.profiles?.username || "Jemand", avatar_path: r.profiles?.avatar_path || null,
    })));
    setGroupsLoaded(true);
  }, [userId]);

  useEffect(() => { reloadGroups(); }, [reloadGroups]);
  useEffect(() => { if (tab === "friends") reloadGroups(); }, [tab, reloadGroups]);

  // ---- Sitzplätze: wer aus meinen Gruppen sitzt gerade wo? ----------------
  // (die Datenbank liefert nur eigene + Gruppen-Check-ins, die noch laufen)
  const [checkins, setCheckins] = useState([]);
  const hasGroups = groups.length > 0;
  const reloadSeats = useCallback(async () => {
    if (!userId || !hasGroups) { setCheckins([]); return; }
    const { data, error } = await supabase.from("seat_checkins")
      .select("user_id, canteen_id, table_id, created_at, expires_at");
    if (!error) setCheckins(data || []);
  }, [userId, hasGroups]);
  useEffect(() => { reloadSeats(); }, [reloadSeats]);
  // Bei „Freunde“ jede Minute, sonst nur alle 3 Min. (für den roten Punkt); im Hintergrund gar nicht
  usePolling(reloadSeats, tab === "friends" ? 60000 : 180000, Boolean(userId && hasGroups));
  useEffect(() => { if (tab === "friends") reloadSeats(); }, [tab, reloadSeats]);

  // Roter Punkt am Freunde-Symbol: jemand hat neu eingecheckt, seit ich
  // zuletzt im Freunde-Tab war (gemerkt pro Gerät)
  const SEEN_KEY = `mensacheck-sitz-gesehen-${userId}`;
  const [seatSeen, setSeatSeen] = useState(0);
  useEffect(() => {
    try { setSeatSeen(Number(localStorage.getItem(SEEN_KEY)) || 0); } catch { setSeatSeen(0); }
  }, [SEEN_KEY]);
  const newSeat = checkins.some((c) => c.user_id !== userId && new Date(c.created_at).getTime() > seatSeen);
  useEffect(() => {
    if (tab !== "friends" || !newSeat) return;
    const now = Date.now();
    setSeatSeen(now);
    try { localStorage.setItem(SEEN_KEY, String(now)); } catch { /* egal */ }
  }, [tab, newSeat, SEEN_KEY]);

  // Profilbilder der Gruppenmitglieder: user_id -> Pfad
  const avatars = useMemo(() => new Map(members.map((m) => [m.user_id, m.avatar_path])), [members]);

  // Alle Leute aus meinen Gruppen (ohne mich): user_id -> Name
  const friends = useMemo(() => {
    const map = new Map();
    for (const m of members) if (m.user_id !== userId) map.set(m.user_id, m.username);
    return map;
  }, [members, userId]);

  // Einladung bearbeiten, sobald man angemeldet ist
  useEffect(() => {
    if (!pendingCode) return;
    if (!userId) { setShowAuth(true); return; }
    if (!groupsLoaded) return;
    let cancelled = false;
    (async () => {
      if (groups.some((g) => g.code === pendingCode)) {
        setPendingCode(null);
        showToast("Du bist schon in dieser Gruppe. 👍");
        return;
      }
      const { data } = await supabase.rpc("preview_group", { p_code: pendingCode });
      if (cancelled) return;
      const g = Array.isArray(data) ? data[0] : data;
      if (!g) {
        setPendingCode(null);
        showToast("Diesen Einladungslink gibt es nicht mehr.");
        return;
      }
      setInvite({ code: pendingCode, name: g.name, members: Number(g.members) });
    })();
    return () => { cancelled = true; };
  }, [pendingCode, userId, groups, groupsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  async function acceptInvite() {
    const code = invite.code;
    setInvite(null);
    setPendingCode(null);
    const { data, error } = await supabase.rpc("join_group", { p_code: code });
    if (error) return showToast(friendlyError(error));
    await reloadGroups();
    setTab("friends");
    showToast(`🎉 Willkommen in „${data?.name || "der Gruppe"}"!`);
  }

  // ---- Abzeichen: neue erkennen und feiern -------------------------------
  // Welche Abzeichen schon gefeiert wurden, merkt sich das Gerät.
  const checkBadges = useCallback(async (silent = false) => {
    if (!userId) return;
    const { data } = await supabase.from("ratings")
      .select("canteen_id, meal_date, meal_name, category, stars, comment, variant").eq("user_id", userId).limit(5000);
    const stats = computeStats(data || []);
    const earned = BADGES.filter((b) => stats[b.metric] >= b.goal).map((b) => b.id);

    const key = `mensacheck-abzeichen2-${userId}`;
    let known = null;
    try { known = JSON.parse(localStorage.getItem(key)); } catch { /* egal */ }
    try { localStorage.setItem(key, JSON.stringify(earned)); } catch { /* egal */ }

    if (silent || !Array.isArray(known)) return; // beim Start nur merken, nicht feiern
    const fresh = BADGES.filter((b) => earned.includes(b.id) && !known.includes(b.id));
    if (fresh.length) setCelebrate((q) => [...q, ...fresh]);
  }, [userId]);

  // Beim Anmelden den aktuellen Stand merken ("abzeichen2": neue Abzeichen von
  // Nov. 2026 werden still übernommen statt alle auf einmal gefeiert). Ganz neue Konten haben noch
  // keine Abzeichen – so wird schon das erste ("Erster Bissen") gefeiert.
  useEffect(() => {
    if (!userId) return;
    let stored = null;
    try { stored = localStorage.getItem(`mensacheck-abzeichen2-${userId}`); } catch { /* egal */ }
    if (stored === null) checkBadges(true);
  }, [userId, checkBadges]);

  const finishCelebration = useCallback(() => setCelebrate((q) => q.slice(1)), []);

  // Liste der Mensen
  useEffect(() => {
    fetch("/api/mensa")
      .then((r) => r.json())
      .then((data) => setCanteens(data.canteens || []))
      .catch(() => {});
  }, []);

  const favorites = useMemo(
    () => new Set(favoritesList.map((f) => dishKey(f.canteen_id, f.meal_name))),
    [favoritesList]
  );

  const toastTimer = useRef(null);
  function showToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current); // ein neuer Hinweis bleibt die vollen 3,5 Sekunden
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }

  function changeCanteen(id) {
    setCanteenId(id);
    saveCanteen(id);
  }

  async function toggleFavorite(cId, mealName) {
    if (!userId) return setShowAuth(true);
    const key = dishKey(cId, mealName);
    if (favorites.has(key)) {
      // gespeicherte Schreibweise(n) verwenden – kann sich leicht unterscheiden
      const names = favoritesList
        .filter((f) => dishKey(f.canteen_id, f.meal_name) === key)
        .map((f) => f.meal_name);
      setFavoritesList((l) => l.filter((f) => dishKey(f.canteen_id, f.meal_name) !== key));
      const { error } = await supabase.from("favorites").delete()
        .eq("user_id", userId).eq("canteen_id", cId).in("meal_name", names.length ? names : [mealName]);
      if (error) showToast(friendlyError(error));
    } else {
      setFavoritesList((l) => [{ canteen_id: cId, meal_name: mealName }, ...l]);
      const { error } = await supabase.from("favorites")
        .insert({ user_id: userId, canteen_id: cId, meal_name: mealName });
      if (error) showToast(friendlyError(error));
      else showToast("❤️ Gemerkt! Du siehst es, wenn es wieder auf dem Plan steht.");
    }
  }

  const canteenName = canteens.find((c) => c.id === canteenId)?.name || "Mensa";
  const subtitle = {
    today: `Was schmeckt heute in der ${canteenName}?`,
    ranking: "Was Leipzig am liebsten isst.",
    me: "Deine Bewertungen, Favoriten und Abzeichen.",
    friends: "Was deine Leute gegessen haben.",
  }[tab];

  return (
    <div style={styles.page}>
      <style>{globalCss}</style>

      <header style={{ ...styles.header, position: "relative", overflow: "hidden" }}>
        <Skyline />
        <div style={{ ...styles.topRow, position: "relative" }}>
          <div style={styles.brandRow}>
            <span style={styles.logo}>◆</span>
            <h1 style={styles.title}>Schmausi</h1>
            <span style={styles.city}>Leipzig</span>
          </div>
          {userId ? (
            <button type="button" style={{ ...styles.userBtn, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => setTab("me")}>
              {avatarPath ? <Avatar name={username || "?"} path={avatarPath} size={20} /> : "👤"} {username || "…"}
            </button>
          ) : (
            <button type="button" style={styles.loginBtn} onClick={() => setShowAuth(true)}>Anmelden</button>
          )}
        </div>
        <p style={{ ...styles.subtitle, position: "relative" }}>{subtitle}</p>
      </header>

      {/* Alle Ansichten bleiben geladen, damit Auswahl und Filter erhalten bleiben */}
      <div style={{ display: tab === "today" ? "block" : "none" }}>
        <WrappedBanner userId={userId} active={tab === "today"} onOpen={(kind) => { setTab("me"); window.scrollTo({ top: 0 }); setOpenWrapped((o) => ({ kind, n: (o?.n || 0) + 1 })); }} />
        <ErrorBoundary>
          <TodayTab
            canteens={canteens}
            canteenId={canteenId}
            onCanteenChange={changeCanteen}
            userId={userId}
            username={username}
            friends={friends}
            avatars={avatars}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            needLogin={() => setShowAuth(true)}
            showToast={showToast}
            onActivity={() => checkBadges(false)}
            active={tab === "today"}
            noTextLimit={noTextLimit}
          />
        </ErrorBoundary>
      </div>
      <div style={{ display: tab === "friends" ? "block" : "none" }}>
        <ErrorBoundary>
          <FriendsTab
            userId={userId}
            username={username}
            groups={groups}
            members={members}
            reloadGroups={reloadGroups}
            canteens={canteens}
            needLogin={() => setShowAuth(true)}
            showToast={showToast}
            active={tab === "friends"}
            noTextLimit={noTextLimit}
            checkins={checkins}
            reloadSeats={reloadSeats}
            homeCanteen={canteenId}
          />
        </ErrorBoundary>
      </div>
      <div style={{ display: tab === "ranking" ? "block" : "none" }}>
        <ErrorBoundary>
          <RankingTab
            canteens={canteens} canteenId={canteenId} active={tab === "ranking"}
            userId={userId} username={username} friends={friends}
            needLogin={() => setShowAuth(true)} showToast={showToast} noTextLimit={noTextLimit}
          />
        </ErrorBoundary>
      </div>
      <div style={{ display: tab === "me" ? "block" : "none" }}>
        <ErrorBoundary>
          <ProfileTab
            userId={userId}
            username={username}
            canteens={canteens}
            favoritesList={favoritesList}
            onToggleFavorite={toggleFavorite}
            needLogin={() => setShowAuth(true)}
            onSignOut={async () => { await pushSignOut(); supabase.auth.signOut(); setTab("today"); }}
            friends={friends}
            onDeleted={() => { setTab("today"); window.scrollTo({ top: 0 }); showToast("Dein Konto wurde gelöscht. Mach's gut! 👋"); }}
            theme={theme}
            onThemeChange={setTheme}
            active={tab === "me"}
            avatarPath={avatarPath}
            onAvatarChange={(p) => { setAvatarPath(p); reloadGroups(); }}
            onUsernameChange={(n) => { setUsername(n); reloadGroups(); }}
            openWrapped={openWrapped}
            showToast={showToast}
          />
        </ErrorBoundary>
      </div>

      <footer style={styles.footer}>
        Speiseplan: OpenMensa / Studentenwerk Leipzig · Preise für Studierende, ohne Gewähr.<br />
        Testversion von Schmausi.<br />
        <LegalLinks onOpen={setLegal} />
      </footer>

      <nav style={{ ...styles.nav, ...(keyboardOpen ? { display: "none" } : {}) }} aria-label="Hauptnavigation">
        <div style={styles.navInner}>
          {TABS.map((t) => (
            <button
              key={t.id} type="button"
              style={{ ...styles.navBtn, ...(tab === t.id ? styles.navBtnOn : {}) }}
              onClick={() => { setTab(t.id); window.scrollTo({ top: 0 }); }}
              aria-current={tab === t.id ? "page" : undefined}
            >
              <span style={{ position: "relative", display: "inline-block" }}>
                <span style={{ ...styles.navIcon, filter: tab === t.id ? "none" : "grayscale(1)" }}>{t.icon}</span>
                {t.id === "friends" && newSeat && tab !== "friends" && (
                  <span aria-label="Neuer Sitzplatz" style={{ position: "absolute", top: -1, right: -6, width: 10, height: 10, borderRadius: "50%", background: "#D93025", border: `2px solid ${C.bg}` }} />
                )}
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {toast && <div style={styles.toast} role="status">{toast}</div>}
      {recovery && (
        <NewPasswordSheet
          onClose={() => setRecovery(false)}
          onDone={() => { setRecovery(false); showToast("🔑 Passwort geändert. Du bist angemeldet."); }}
        />
      )}
      {showAuth && (
        <AuthSheet
          onClose={() => setShowAuth(false)}
          onLegal={setLegal}
          note={pendingCode && !userId ? "Du wurdest in eine Gruppe eingeladen. Melde dich an oder registriere dich, um beizutreten." : null}
        />
      )}
      {invite && (
        <div style={styles.overlay} onClick={() => { setInvite(null); setPendingCode(null); }}>
          <div style={{ ...styles.sheet, textAlign: "center" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Gruppeneinladung">
            <div style={{ fontSize: 40 }}>👥</div>
            <p style={{ margin: "6px 0 0", color: C.muted, fontSize: 14 }}>Du wurdest eingeladen in</p>
            <h2 style={{ margin: "4px 0 2px", fontSize: 22 }}>{invite.name}</h2>
            <p style={{ margin: "0 0 18px", color: C.muted, fontSize: 14 }}>
              {invite.members} {invite.members === 1 ? "Mitglied" : "Mitglieder"}
            </p>
            <button type="button" style={styles.primaryBtn} onClick={acceptInvite}>Beitreten</button>
            <button type="button" style={styles.linkBtn} onClick={() => { setInvite(null); setPendingCode(null); }}>
              Nein, danke
            </button>
          </div>
        </div>
      )}
      {legal && <LegalSheet page={legal} onClose={() => setLegal(null)} />}
      {celebrate.length > 0 && <Celebration key={celebrate[0].id} badge={celebrate[0]} onDone={finishCelebration} />}
    </div>
  );
}
