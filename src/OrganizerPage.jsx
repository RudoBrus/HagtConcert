import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { ProgramEditor } from "./ProgramPage";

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

function registrationPerformance(registration) {
  if (registration.registration_type === "artist") return "Solo";
  if (registration.registration_type === "band") return registration.band_name;
  return "";
}

function groupAttendance(registrations) {
  const groups = new Map();
  for (const registration of registrations) {
    const key = registration.name.trim().toLocaleLowerCase();
    let attendee = groups.get(key);
    if (!attendee) {
      attendee = { key, name: registration.name, registrations: [], performances: [] };
      groups.set(key, attendee);
    }
    attendee.registrations.push(registration);
    const performance = registrationPerformance(registration);
    if (performance && !attendee.performances.includes(performance)) {
      attendee.performances.push(performance);
    }
  }
  return Array.from(groups.values());
}

function LineupPhotoEditor({ act, isBusy, isUploading, onPhotoUpload, onCropSave, onNotice }) {
  const [selection, setSelection] = useState(null);
  const [isSavingCrop, setIsSavingCrop] = useState(false);
  const [cropError, setCropError] = useState("");
  const dialogRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    if (!selection?.file) return undefined;
    const previewUrl = URL.createObjectURL(selection.file);
    setSelection((current) => current?.file === selection.file
      ? { ...current, src: previewUrl }
      : current);
    return () => URL.revokeObjectURL(previewUrl);
  }, [selection?.file]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selection || !dialog || dialog.open) return undefined;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [Boolean(selection)]);

  function chooseFile(file) {
    if (!imageTypes[file.type]) {
      onNotice("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > maxImageSize) {
      onNotice("That image is too large. Choose a file under 5 MB.");
      return;
    }
    onNotice("");
    setSelection({ file, src: "", x: 50, y: 50 });
  }

  function startDrag(event) {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      cropX: selection.x,
      cropY: selection.y,
      width: bounds.width,
      height: bounds.height,
    };
  }

  function moveCrop(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const clamp = (value) => Math.round(Math.min(100, Math.max(0, value)));
    setSelection((current) => ({
      ...current,
      x: clamp(drag.cropX - ((event.clientX - drag.startX) / drag.width) * 100),
      y: clamp(drag.cropY - ((event.clientY - drag.startY) / drag.height) * 100),
    }));
  }

  async function saveCrop() {
    setCropError("");
    setIsSavingCrop(true);
    const saved = selection.file
      ? await onPhotoUpload(act, selection.file, selection.x, selection.y)
      : await onCropSave(act, selection.x, selection.y);
    setIsSavingCrop(false);
    if (saved) {
      setSelection(null);
    } else {
      setCropError("Couldn’t save the photo crop. Please try again.");
    }
  }

  return (
    <>
      <label className="organizer-upload">
        {isUploading ? "Saving photo…" : act.photo_path ? "Replace photo" : "Add a photo"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={isBusy}
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = "";
            if (file) chooseFile(file);
          }}
        />
      </label>
      {act.photo_path && (
        <button
          className="organizer-visibility"
          type="button"
          onClick={() => setSelection({
            src: photoUrl(act.photo_path),
            file: null,
            x: act.photo_position_x ?? 50,
            y: act.photo_position_y ?? 50,
          })}
          disabled={isBusy}
        >
          Adjust photo crop
        </button>
      )}
      {selection && (
        <dialog
          className="photo-crop-dialog"
          ref={dialogRef}
          aria-labelledby="photo-crop-title"
          onCancel={() => setSelection(null)}
          onClose={() => setSelection(null)}
        >
          <div className="photo-crop-content">
            <p className="eyebrow"><span className="live-dot" /> Lineup photo</p>
            <h2 id="photo-crop-title">Choose the crop.</h2>
            <p className="photo-crop-help">Drag the image or use the controls to frame it in the square.</p>
            <div
              className="photo-crop-preview"
              onPointerDown={startDrag}
              onPointerMove={moveCrop}
              onPointerUp={() => { dragRef.current = null; }}
              onPointerCancel={() => { dragRef.current = null; }}
            >
              {selection.src && (
                <img
                  src={selection.src}
                  alt="Preview of the selected lineup photo crop"
                  draggable="false"
                  style={{ objectPosition: `${selection.x}% ${selection.y}%` }}
                />
              )}
            </div>
            <label className="photo-crop-slider">
              Horizontal framing
              <input
                type="range"
                min="0"
                max="100"
                value={selection.x}
                onChange={(event) => setSelection((current) => ({
                  ...current,
                  x: Number(event.target.value),
                }))}
              />
            </label>
            <label className="photo-crop-slider">
              Vertical framing
              <input
                type="range"
                min="0"
                max="100"
                value={selection.y}
                onChange={(event) => setSelection((current) => ({
                  ...current,
                  y: Number(event.target.value),
                }))}
              />
            </label>
            {cropError && <p className="photo-crop-error" role="status">{cropError}</p>}
            <div className="photo-crop-actions">
              <button
                className="organizer-visibility"
                type="button"
                onClick={() => setSelection(null)}
                disabled={isSavingCrop || isBusy}
              >
                Cancel
              </button>
              <button
                className="button button-pink"
                type="button"
                onClick={() => void saveCrop()}
                disabled={!selection.src || isSavingCrop || isBusy}
              >
                {isSavingCrop || isBusy ? "Saving…" : selection.file ? "Save photo" : "Save crop"}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

function LineupActEditor({
  act,
  isUploading,
  isUploadBusy,
  isSaving,
  isRemoving,
  isReordering,
  index,
  count,
  onPhotoUpload,
  onCropSave,
  onSave,
  onMove,
  onRemove,
  onToggleVisibility,
}) {
  const [displayName, setDisplayName] = useState(act.display_name);
  const [instrument, setInstrument] = useState(act.instrument ?? "");
  const [members, setMembers] = useState(act.members ?? "");
  const [notice, setNotice] = useState("");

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
          ? (
            <img
              className="organizer-act-photo"
              src={photoUrl(act.photo_path)}
              alt=""
              style={{ objectPosition: `${act.photo_position_x ?? 50}% ${act.photo_position_y ?? 50}%` }}
            />
          )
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
        <button className="button button-pink organizer-save" type="submit" disabled={isSaving || isRemoving}>
          {isSaving ? "Saving…" : "Save changes"}
        </button>
      </form>
      <div className="organizer-act-actions">
        <div className="lineup-order-controls" role="group" aria-label="Change lineup order">
          <span>Order</span>
          <button
            type="button"
            onClick={() => void onMove(act.id, -1)}
            disabled={index === 0 || isReordering || isRemoving}
            aria-label={`Move ${act.display_name} up in the lineup`}
            title="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => void onMove(act.id, 1)}
            disabled={index === count - 1 || isReordering || isRemoving}
            aria-label={`Move ${act.display_name} down in the lineup`}
            title="Move down"
          >
            ↓
          </button>
        </div>
        <LineupPhotoEditor
          act={act}
          isBusy={isUploadBusy || isSaving}
          isUploading={isUploading}
          onPhotoUpload={onPhotoUpload}
          onCropSave={onCropSave}
          onNotice={setNotice}
        />
        {notice && <span className="organizer-photo-inline-note" role="status">{notice}</span>}
        <button
          className="organizer-visibility"
          type="button"
          onClick={() => void onToggleVisibility(act)}
          disabled={isSaving || isUploadBusy || isRemoving}
        >
          {act.is_published ? "Hide from lineup" : "Restore to lineup"}
        </button>
        <button
          className="organizer-remove"
          type="button"
          onClick={() => void onRemove(act)}
          disabled={isSaving || isUploadBusy || isRemoving || isReordering}
        >
          {isRemoving ? "Removing…" : "Remove act"}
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
  const [registrations, setRegistrations] = useState([]);
  const [isLoadingLineup, setIsLoadingLineup] = useState(false);
  const [lineupError, setLineupError] = useState("");
  const [attendanceError, setAttendanceError] = useState("");
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingActId, setUploadingActId] = useState("");
  const [savingActId, setSavingActId] = useState("");
  const [deletingRegistrationIds, setDeletingRegistrationIds] = useState([]);
  const [deletingLineupId, setDeletingLineupId] = useState("");
  const [isReorderingLineup, setIsReorderingLineup] = useState(false);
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
    async function loadOrganizerData() {
      const [lineupResult, attendanceResult] = await Promise.all([
        supabase
          .from("lineup")
          .select("id, rsvp_id, position, entry_type, display_name, instrument, members, photo_path, photo_position_x, photo_position_y, is_published, created_at")
          .order("position", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("rsvps")
          .select("id, name, registration_type, artist_name, instrument, band_name, band_members, created_at")
          .order("created_at", { ascending: false }),
      ]);

      if (!isActive) return;
      if (lineupResult.error) {
        console.error("Organizer lineup load failed:", lineupResult.error);
        setLineupError("Couldn’t load the lineup. Please refresh and try again.");
      } else {
        setLineup(lineupResult.data ?? []);
        setLineupError("");
      }
      if (attendanceResult.error) {
        console.error("Organizer attendance load failed:", attendanceResult.error);
        setAttendanceError("Couldn’t load registrations. Please refresh and try again.");
      } else {
        setRegistrations(attendanceResult.data ?? []);
        setAttendanceError("");
      }
      setIsLoadingLineup(false);
      setIsLoadingAttendance(false);
    }

    setIsLoadingLineup(true);
    setIsLoadingAttendance(true);
    const channel = supabase
      .channel("organizer-lineup")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lineup_revision" }, loadOrganizerData)
      .subscribe();
    void loadOrganizerData();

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

  async function handlePhotoUpload(act, file, photoPositionX, photoPositionY) {
    setNotice("");
    if (!imageTypes[file.type]) {
      setNotice("Choose a JPG, PNG, or WebP image.");
      return false;
    }
    if (file.size > maxImageSize) {
      setNotice("That image is too large. Choose a file under 5 MB.");
      return false;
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
        .update({
          photo_path: path,
          photo_position_x: photoPositionX,
          photo_position_y: photoPositionY,
        })
        .eq("id", act.id)
        .select("id")
        .single();
      if (updateError) throw updateError;

      setLineup((current) => current.map((entry) => (
        entry.id === act.id
          ? {
            ...entry,
            photo_path: path,
            photo_position_x: photoPositionX,
            photo_position_y: photoPositionY,
          }
          : entry
      )));

      if (act.photo_path) {
        const { error: removeError } = await supabase.storage
          .from("lineup-photos")
          .remove([act.photo_path]);
        if (removeError) {
          console.error("Previous lineup photo cleanup failed:", removeError);
          setNotice("The new photo is live, but the previous file couldn’t be removed.");
          return true;
        }
      }
      setNotice(`Photo updated for ${act.display_name}.`);
      return true;
    } catch (error) {
      console.error("Lineup photo upload failed:", error);
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from("lineup-photos")
          .remove([uploadedPath]);
        if (cleanupError) console.error("Failed upload cleanup failed:", cleanupError);
      }
      setNotice("Couldn’t save that photo. Please try again.");
      return false;
    } finally {
      setIsUploading(false);
      setUploadingActId("");
    }
  }

  async function handleCropSave(act, photoPositionX, photoPositionY) {
    setSavingActId(act.id);
    setNotice("");
    try {
      const { error } = await supabase
        .from("lineup")
        .update({
          photo_position_x: photoPositionX,
          photo_position_y: photoPositionY,
        })
        .eq("id", act.id);
      if (error) throw error;

      setLineup((current) => current.map((entry) => (
        entry.id === act.id
          ? { ...entry, photo_position_x: photoPositionX, photo_position_y: photoPositionY }
          : entry
      )));
      setNotice(`Photo crop updated for ${act.display_name}.`);
      return true;
    } catch (error) {
      console.error("Lineup photo crop update failed:", error);
      setNotice("Couldn’t save that photo crop. Please try again.");
      return false;
    } finally {
      setSavingActId("");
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
        .select("id, rsvp_id, position, entry_type, display_name, instrument, members, photo_path, photo_position_x, photo_position_y, is_published, created_at")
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

  async function handleMoveLineupAct(id, direction) {
    setIsReorderingLineup(true);
    setNotice("");
    let orderWasSaved = false;
    try {
      const { error } = await supabase.rpc("move_lineup_act", {
        p_act_id: id,
        p_direction: direction,
      });
      if (error) throw error;
      orderWasSaved = true;

      const { data, error: reloadError } = await supabase
        .from("lineup")
        .select("id, rsvp_id, position, entry_type, display_name, instrument, members, photo_path, photo_position_x, photo_position_y, is_published, created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (reloadError) throw reloadError;
      setLineup(data ?? []);
      setNotice("Lineup order updated.");
    } catch (error) {
      console.error("Lineup reordering failed:", error);
      setNotice(orderWasSaved
        ? "The order changed, but the lineup couldn’t be refreshed. Please reload the page."
        : "Couldn’t change the lineup order. Please try again.");
    } finally {
      setIsReorderingLineup(false);
    }
  }

  async function handleRemoveAttendee(attendee) {
    const registrationIds = attendee.registrations.map((registration) => registration.id);
    const performanceSummary = attendee.performances.length
      ? ` Their performances (${attendee.performances.join(", ")}) will also be removed from the lineup.`
      : "";
    const confirmation = `Remove ${attendee.name} and all ${registrationIds.length} signup${registrationIds.length === 1 ? "" : "s"} from attendance?${performanceSummary} This cannot be undone.`;
    if (!window.confirm(confirmation)) return;

    setDeletingRegistrationIds(registrationIds);
    setNotice("");
    try {
      const { data: linkedActs, error: lineupLookupError } = await supabase
        .from("lineup")
        .select("id, photo_path")
        .in("rsvp_id", registrationIds);
      if (lineupLookupError) throw lineupLookupError;

      const { error: deleteError } = await supabase
        .from("rsvps")
        .delete()
        .in("id", registrationIds)
        .select("id");
      if (deleteError) throw deleteError;

      const registrationIdSet = new Set(registrationIds);
      setRegistrations((current) => current.filter((entry) => !registrationIdSet.has(entry.id)));
      setLineup((current) => current.filter((act) => !registrationIdSet.has(act.rsvp_id)));
      setNotice(attendee.performances.length
        ? `${attendee.name} and all their signups were removed from attendance and lineup.`
        : `${attendee.name} and all their signups were removed from attendance.`);

      const photoPaths = (linkedActs ?? []).map((act) => act.photo_path).filter(Boolean);
      if (photoPaths.length) {
        const { error: photoError } = await supabase.storage
          .from("lineup-photos")
          .remove(photoPaths);
        if (photoError) {
          console.error("Removed registration photo cleanup failed:", photoError);
          setNotice("The person was removed, but one or more lineup photos could not be deleted.");
        }
      }
    } catch (error) {
      console.error("Attendee removal failed:", error);
      setNotice("Couldn’t remove that person and their signups. Please try again.");
    } finally {
      setDeletingRegistrationIds([]);
    }
  }

  async function handleRemoveLineupAct(act) {
    if (!window.confirm(`Remove ${act.display_name} from the lineup? Their signup will remain on the attendance list. This cannot be undone.`)) {
      return;
    }

    setDeletingLineupId(act.id);
    setNotice("");
    try {
      const { error } = await supabase
        .from("lineup")
        .delete()
        .eq("id", act.id)
        .select("id")
        .single();
      if (error) throw error;

      setLineup((current) => current.filter((entry) => entry.id !== act.id));
      setNotice(`${act.display_name} was removed from the lineup. The signup remains on attendance.`);

      if (act.photo_path) {
        const { error: photoError } = await supabase.storage
          .from("lineup-photos")
          .remove([act.photo_path]);
        if (photoError) {
          console.error("Removed lineup photo cleanup failed:", photoError);
          setNotice("The act was removed, but its photo could not be deleted.");
        }
      }
    } catch (error) {
      console.error("Lineup removal failed:", error);
      setNotice("Couldn’t remove that act. Please try again.");
    } finally {
      setDeletingLineupId("");
    }
  }

  const attendanceGroups = groupAttendance(registrations);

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
            <section className="organizer-attendance" aria-labelledby="attendance-title">
              <div className="organizer-attendance-heading">
                <h2 id="attendance-title">Attendance list</h2>
                {!isLoadingAttendance && !attendanceError && (
                  <span>{attendanceGroups.length} {attendanceGroups.length === 1 ? "person" : "people"}</span>
                )}
              </div>
              {isLoadingAttendance && <p className="organizer-message">Loading registrations…</p>}
              {attendanceError && <p className="organizer-message organizer-error" role="status">{attendanceError}</p>}
              {!isLoadingAttendance && !attendanceError && attendanceGroups.length === 0 && (
                <p className="organizer-message">No one has signed up yet.</p>
              )}
              {attendanceGroups.length > 0 && (
                <ul className="attendance-list">
                  {attendanceGroups.map((attendee) => {
                    const isRemovingAttendee = attendee.registrations.some(
                      (registration) => deletingRegistrationIds.includes(registration.id)
                    );
                    return (
                      <li className="attendance-entry" key={attendee.key}>
                        <div className="attendance-entry-person">
                          <strong>{attendee.name}</strong>
                          {attendee.performances.length > 0 && (
                            <p>{attendee.performances.join(" · ")}</p>
                          )}
                        </div>
                        <div className="attendance-entry-actions">
                          <button
                            className="organizer-remove"
                            type="button"
                            onClick={() => void handleRemoveAttendee(attendee)}
                            disabled={Boolean(
                              deletingRegistrationIds.length || deletingLineupId || isUploading
                              || savingActId || isReorderingLineup
                            )}
                            aria-label={`Remove ${attendee.name} and all signups`}
                          >
                            {isRemovingAttendee ? "Removing…" : "Remove signup"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            {isLoadingLineup && <p className="organizer-message">Loading artists and bands…</p>}
            {lineupError && <p className="organizer-message organizer-error" role="status">{lineupError}</p>}
            {notice && <p className="organizer-message" role="status">{notice}</p>}
            {!isLoadingLineup && !lineupError && lineup.length === 0 && (
              <p className="organizer-message">No artists or bands have registered yet.</p>
            )}
            {lineup.map((act, index) => (
              <LineupActEditor
                act={act}
                key={act.id}
                index={index}
                count={lineup.length}
                isReordering={isReorderingLineup}
                isRemoving={deletingLineupId === act.id || deletingRegistrationIds.includes(act.rsvp_id)}
                isUploading={isUploading && uploadingActId === act.id}
                isUploadBusy={isUploading}
                isSaving={savingActId === act.id}
                onPhotoUpload={handlePhotoUpload}
                onCropSave={handleCropSave}
                onSave={handleSaveAct}
                onMove={handleMoveLineupAct}
                onRemove={handleRemoveLineupAct}
                onToggleVisibility={handleToggleVisibility}
              />
            ))}
            <p className="organizer-photo-note">
              JPG, PNG, or WebP · 5 MB max · Photos are public; drag or adjust the crop controls to choose the square framing.
            </p>
            <ProgramEditor />
          </div>
        )}
      </section>
    </main>
  );
}
