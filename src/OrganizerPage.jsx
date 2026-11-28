import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const maxImageSize = 5 * 1024 * 1024;

function photoUrl(path) {
  return path
    ? supabase.storage.from("lineup-photos").getPublicUrl(path).data.publicUrl
    : "";
}

function LineupActEditor({
  act,
  isUploading,
  isUploadBusy,
  isSaving,
  onPhotoUpload,
  onSave,
  onToggleVisibility,
}) {
  const [displayName, setDisplayName] = useState(act.display_name);
  const [instrument, setInstrument] = useState(act.instrument ?? "");
  const [members, setMembers] = useState(act.members ?? "");

  useEffect(() => {
    setDisplayName(act.display_name);
    setInstrument(act.instrument ?? "");
    setMembers(act.members ?? "");
  }, [act.display_name, act.instrument, act.members]);

  async function handleSubmit(event) {
    event.preventDefault();
    await onSave(act.id, {
      display_name: displayName.trim(),
      instrument: act.entry_type === "artist" ? instrument.trim() || null : null,
      members: act.entry_type === "band" ? members.trim() : null,
    });
  }

  return (
    <article className={`organizer-act${act.is_published ? "" : " organizer-act-hidden"}`}>
      <div className="organizer-act-details">
        {act.photo_path
          ? <img className="organizer-act-photo" src={photoUrl(act.photo_path)} alt="" />
          : <div className="organizer-act-photo organizer-photo-empty" aria-hidden="true">✳</div>}
        <div>
          <span className="lineup-type">{act.entry_type === "band" ? "Band" : "Artist"}</span>
          <strong className="organizer-act-status">{act.is_published ? "On the public lineup" : "Hidden from public"}</strong>
        </div>
      </div>
      <form className="organizer-act-edit" onSubmit={handleSubmit}>
        <label>
          {act.entry_type === "band" ? "Band name" : "Artist name"}
          <input
            value={displayName}
            maxLength="120"
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
        </label>
        {act.entry_type === "artist" ? (
          <label>
            Instrument(s)
            <input
              value={instrument}
              maxLength="120"
              onChange={(event) => setInstrument(event.target.value)}
              placeholder="Vocals, guitar, piano…"
            />
          </label>
        ) : (
          <label>
            Band members
            <textarea
              value={members}
              maxLength="500"
              onChange={(event) => setMembers(event.target.value)}
              rows="3"
              required
            />
          </label>
        )}
        <button className="button button-pink organizer-save" type="submit" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save changes"}
        </button>
      </form>
      <div className="organizer-act-actions">
        <label className="organizer-upload">
          {isUploading ? "Saving photo…" : act.photo_path ? "Replace photo" : "Add a photo"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={isUploadBusy}
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              event.target.value = "";
              if (file) void onPhotoUpload(act, file);
            }}
          />
        </label>
        <button
          className="organizer-visibility"
          type="button"
          onClick={() => void onToggleVisibility(act)}
          disabled={isSaving}
        >
          {act.is_published ? "Hide from lineup" : "Restore to lineup"}
        </button>
      </div>
    </article>
  );
}

export default function OrganizerPage() {
  const [session, setSession] = useState(null);
  const [isLoadingSession, setIsLoadingSession] = useState(Boolean(supabase));
  const [authError, setAuthError] = useState("");
  const [lineup, setLineup] = useState([]);
  const [isLoadingLineup, setIsLoadingLineup] = useState(false);
  const [lineupError, setLineupError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingActId, setUploadingActId] = useState("");
  const [savingActId, setSavingActId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;

    let isActive = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthError("");
      setIsLoadingSession(false);
    });

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!isActive) return;
        if (error) {
          console.error("Organizer session lookup failed:", error);
          setAuthError("Couldn’t check your sign-in. Please refresh and try again.");
        } else {
          setSession(data.session);
        }
        setIsLoadingSession(false);
      })
      .catch((error) => {
        if (!isActive) return;
        console.error("Organizer session lookup failed:", error);
        setAuthError("Couldn’t check your sign-in. Please refresh and try again.");
        setIsLoadingSession(false);
      });

    return () => {
      isActive = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return undefined;

    let isActive = true;
    async function loadLineup() {
      const { data, error } = await supabase
        .from("lineup")
        .select("id, entry_type, display_name, instrument, members, photo_path, is_published, created_at")
        .order("created_at", { ascending: true });

      if (!isActive) return;
      if (error) {
        console.error("Organizer lineup load failed:", error);
        setLineupError("Couldn’t load the lineup. Please refresh and try again.");
      } else {
        setLineup(data ?? []);
        setLineupError("");
      }
      setIsLoadingLineup(false);
    }

    setIsLoadingLineup(true);
    const channel = supabase
      .channel("organizer-lineup")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lineup_revision" }, loadLineup)
      .subscribe();
    void loadLineup();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [session?.user.id]);

  async function handleSignIn(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setAuthError("");

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(formData.get("email")).trim(),
        password: String(formData.get("password")),
      });
      if (error) throw error;
    } catch (error) {
      console.error("Organizer sign-in failed:", error);
      setAuthError("Sign-in failed. Check your email and password, then try again.");
    }
  }

  async function handleSignOut() {
    setAuthError("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.error("Organizer sign-out failed:", error);
      setAuthError("Couldn’t sign out. Please try again.");
    }
  }

  async function handlePhotoUpload(act, file) {
    setNotice("");
    if (!imageTypes[file.type]) {
      setNotice("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > maxImageSize) {
      setNotice("That image is too large. Choose a file under 5 MB.");
      return;
    }

    const path = `${act.id}/${crypto.randomUUID()}.${imageTypes[file.type]}`;
    setIsUploading(true);
    setUploadingActId(act.id);
    let uploadedPath = "";

    try {
      const { error: uploadError } = await supabase.storage
        .from("lineup-photos")
        .upload(path, file, {
          cacheControl: "3600",
          contentType: file.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;
      uploadedPath = path;

      const { error: updateError } = await supabase
        .from("lineup")
        .update({ photo_path: path })
        .eq("id", act.id)
        .select("id")
        .single();
      if (updateError) throw updateError;

      setLineup((current) => current.map((entry) => (
        entry.id === act.id ? { ...entry, photo_path: path } : entry
      )));

      if (act.photo_path) {
        const { error: removeError } = await supabase.storage
          .from("lineup-photos")
          .remove([act.photo_path]);
        if (removeError) {
          console.error("Previous lineup photo cleanup failed:", removeError);
          setNotice("The new photo is live, but the previous file couldn’t be removed.");
          return;
        }
      }
      setNotice(`Photo updated for ${act.display_name}.`);
    } catch (error) {
      console.error("Lineup photo upload failed:", error);
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from("lineup-photos")
          .remove([uploadedPath]);
        if (cleanupError) console.error("Failed upload cleanup failed:", cleanupError);
      }
      setNotice("Couldn’t save that photo. Please try again.");
    } finally {
      setIsUploading(false);
      setUploadingActId("");
    }
  }

  async function handleSaveAct(id, changes) {
    if (!changes.display_name || (changes.members !== null && !changes.members)) {
      setNotice("Add a name and, for bands, at least one member.");
      return;
    }

    setSavingActId(id);
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("lineup")
        .update(changes)
        .eq("id", id)
        .select("id, entry_type, display_name, instrument, members, photo_path, is_published, created_at")
        .single();
      if (error) throw error;

      setLineup((current) => current.map((act) => (act.id === id ? data : act)));
      setNotice(`Lineup details updated for ${data.display_name}.`);
    } catch (error) {
      console.error("Lineup edit failed:", error);
      setNotice("Couldn’t save those lineup changes. Please try again.");
    } finally {
      setSavingActId("");
    }
  }

  async function handleToggleVisibility(act) {
    setSavingActId(act.id);
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("lineup")
        .update({ is_published: !act.is_published })
        .eq("id", act.id)
        .select("id, is_published")
        .single();
      if (error) throw error;

      setLineup((current) => current.map((entry) => (
        entry.id === act.id ? { ...entry, is_published: data.is_published } : entry
      )));
      setNotice(data.is_published
        ? `${act.display_name} is back on the public lineup.`
        : `${act.display_name} is hidden from the public lineup.`);
    } catch (error) {
      console.error("Lineup visibility update failed:", error);
      setNotice("Couldn’t update lineup visibility. Please try again.");
    } finally {
      setSavingActId("");
    }
  }

  return (
    <main className="organizer-page">
      <header className="organizer-header">
        <a className="wordmark" href="/">
          <span className="wordmark-icon" aria-hidden="true">OFY</span>
          <span className="wordmark-text">Open Mic.<br />Floor’s Yours.</span>
        </a>
        <a className="organizer-back-link" href="/">Back to the site ↗</a>
      </header>

      <section className="organizer-content">
        <p className="eyebrow"><span className="live-dot" /> Organizer tools</p>
        <h1>Dress the <em>lineup.</em></h1>
        <p className="organizer-intro">
          Edit artist and band details, add photos, or hide an act from the public lineup.
        </p>

        {!supabase && <p className="organizer-message" role="status">Supabase isn’t configured for this site.</p>}
        {supabase && isLoadingSession && <p className="organizer-message">Checking sign-in…</p>}
        {authError && <p className="organizer-message organizer-error" role="status">{authError}</p>}

        {supabase && !isLoadingSession && !session && (
          <form className="organizer-login" onSubmit={handleSignIn}>
            <label>
              Organizer email
              <input name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              Password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button className="button button-pink" type="submit">Sign in</button>
            <p className="form-disclaimer">
              Use the shared organizer login. Disable Supabase Auth signups; event RSVPs remain open.
            </p>
          </form>
        )}

        {session && (
          <div className="organizer-tools">
            <div className="organizer-tools-top">
              <p>Signed in as <strong>{session.user.email}</strong></p>
              <button className="organizer-signout" type="button" onClick={handleSignOut}>Sign out</button>
            </div>
            {isLoadingLineup && <p className="organizer-message">Loading artists and bands…</p>}
            {lineupError && <p className="organizer-message organizer-error" role="status">{lineupError}</p>}
            {notice && <p className="organizer-message" role="status">{notice}</p>}
            {!isLoadingLineup && !lineupError && lineup.length === 0 && (
              <p className="organizer-message">No artists or bands have registered yet.</p>
            )}
            {lineup.map((act) => (
              <LineupActEditor
                act={act}
                key={act.id}
                isUploading={isUploading && uploadingActId === act.id}
                isUploadBusy={isUploading}
                isSaving={savingActId === act.id}
                onPhotoUpload={handlePhotoUpload}
                onSave={handleSaveAct}
                onToggleVisibility={handleToggleVisibility}
              />
            ))}
            <p className="organizer-photo-note">
              JPG, PNG, or WebP · 5 MB max · Photos are public and crop to a square in the lineup.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
