import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "./supabaseClient";
import OrganizerPage from "./OrganizerPage";
import ProgramPage from "./ProgramPage";
import { getImageValidationError, imageTypes } from "./imageUploads";
import "./styles.css";

const SHOW_PROGRAM_LINK = false;

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="M4.2 10h11.6M10 4.2l5.8 5.8-5.8 5.8" />
    </svg>
  );
}

function cropSquarePhoto(file, crop) {
  return new Promise((resolve, reject) => {
    const previewUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      try {
        const side = Math.min(crop.size * Math.min(image.naturalWidth, image.naturalHeight), image.naturalWidth, image.naturalHeight);
        const sourceX = Math.max(0, Math.min(image.naturalWidth - side, crop.x * image.naturalWidth));
        const sourceY = Math.max(0, Math.min(image.naturalHeight - side, crop.y * image.naturalHeight));
        const outputSize = Math.max(1, Math.min(1024, Math.round(side)));
        const canvas = document.createElement("canvas");
        canvas.width = outputSize;
        canvas.height = outputSize;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not create an image canvas.");

        context.drawImage(image, sourceX, sourceY, side, side, 0, 0, outputSize, outputSize);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(previewUrl);
          if (!blob) {
            reject(new Error("Could not create the cropped photo."));
            return;
          }
          resolve(new File([blob], "lineup-photo.jpg", { type: "image/jpeg" }));
        }, "image/jpeg", 0.9);
      } catch (error) {
        URL.revokeObjectURL(previewUrl);
        reject(error);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      reject(new Error("Could not load the selected photo."));
    };
    image.src = previewUrl;
  });
}

function App() {
  const [registrationType, setRegistrationType] = useState("artist");
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoCrop, setPhotoCrop] = useState(null);
  const [photoImageSize, setPhotoImageSize] = useState(null);
  const photoCropFrameRef = React.useRef(null);
  const photoCropDragRef = React.useRef(null);
  const [lineup, setLineup] = useState([]);
  const [isLoadingLineup, setIsLoadingLineup] = useState(Boolean(supabase));
  const [lineupError, setLineupError] = useState("");
  const [lineupConnectionError, setLineupConnectionError] = useState("");

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreviewUrl("");
      setPhotoImageSize(null);
      setPhotoCrop(null);
      return undefined;
    }

    const previewUrl = URL.createObjectURL(photoFile);
    setPhotoPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photoFile]);

  useEffect(() => {
    const frame = photoCropFrameRef.current;
    if (!photoPreviewUrl || !frame) return undefined;
    const resizeObserver = new ResizeObserver(() => {
      const bounds = frame.getBoundingClientRect();
      if (bounds.width && bounds.height) {
        setPhotoImageSize({ width: bounds.width, height: bounds.height });
      }
    });
    resizeObserver.observe(frame);
    return () => resizeObserver.disconnect();
  }, [photoPreviewUrl]);

  function startPhotoCropDrag(event) {
    if (!photoCrop || !photoImageSize || event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const resize = event.target.dataset.cropResize === "true";
    event.currentTarget.setPointerCapture(event.pointerId);
    photoCropDragRef.current = {
      pointerId: event.pointerId,
      resize,
      startX: event.clientX,
      startY: event.clientY,
      crop: photoCrop,
      imageSize: photoImageSize,
    };
  }

  function movePhotoCrop(event) {
    const drag = photoCropDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const { width, height } = drag.imageSize;
    const minSide = Math.min(width, height);
    const cropSide = drag.crop.size * minSide;
    if (drag.resize) {
      const delta = (event.clientX - drag.startX + event.clientY - drag.startY) / 2;
      const maxSize = Math.min(
        (width - drag.crop.x * width) / minSide,
        (height - drag.crop.y * height) / minSide
      );
      const minSize = Math.min(0.16, maxSize);
      setPhotoCrop({
        ...drag.crop,
        size: Math.max(minSize, Math.min(maxSize, drag.crop.size + delta / minSide)),
      });
      return;
    }

    const x = drag.crop.x + (event.clientX - drag.startX) / width;
    const y = drag.crop.y + (event.clientY - drag.startY) / height;
    setPhotoCrop({
      ...drag.crop,
      x: Math.max(0, Math.min(1 - cropSide / width, x)),
      y: Math.max(0, Math.min(1 - cropSide / height, y)),
    });
  }

  function nudgePhotoCrop(event) {
    if (!photoCrop || !photoImageSize) return;
    const { width, height } = photoImageSize;
    const minSide = Math.min(width, height);
    const step = event.shiftKey ? 0.02 : 0.005;

    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    if (event.shiftKey) {
      const maxSize = Math.min(
        (width - photoCrop.x * width) / minSide,
        (height - photoCrop.y * height) / minSide
      );
      const direction = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : -1;
      const size = photoCrop.size + direction * step;
      setPhotoCrop({ ...photoCrop, size: Math.max(Math.min(0.16, maxSize), Math.min(maxSize, size)) });
      return;
    }

    const delta = step * (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1);
    setPhotoCrop({
      ...photoCrop,
      x: Math.max(0, Math.min(1 - (photoCrop.size * minSide) / width, photoCrop.x + (event.key === "ArrowLeft" ? delta : event.key === "ArrowRight" ? delta : 0))),
      y: Math.max(0, Math.min(1 - (photoCrop.size * minSide) / height, photoCrop.y + (event.key === "ArrowUp" ? delta : event.key === "ArrowDown" ? delta : 0))),
    });
  }

  useEffect(() => {
    if (!supabase) return undefined;

    let isActive = true;
    async function loadLineup() {
      const { data, error } = await supabase
        .from("lineup")
        .select("id, position, entry_type, display_name, instrument, members, photo_path, photo_position_x, photo_position_y, created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (!isActive) return;
      if (error) {
        console.error("Live lineup load failed:", error);
        setLineupError("The live lineup couldn’t be loaded. Please try again later.");
      } else {
        setLineup(data ?? []);
        setLineupError("");
      }
      setIsLoadingLineup(false);
    }

    const channel = supabase
      .channel("public-lineup")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lineup_revision" }, loadLineup)
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Live lineup subscription failed:", status);
          setLineupConnectionError("Live updates are temporarily unavailable. Refresh to see the latest lineup.");
        } else if (status === "SUBSCRIBED") {
          setLineupConnectionError("");
        }
      });

    loadLineup();
    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  async function handleRsvp(event) {
    event.preventDefault();
    if (!supabase) {
      setSubmissionMessage("RSVP saving isn’t set up yet. Please check back soon.");
      return;
    }

    const form = event.currentTarget;
    const formData = new FormData(form);
    const name = String(formData.get("name")).trim();
    const selectedPhoto = registrationType === "audience" ? null : photoFile;
    const photoValidationError = selectedPhoto ? getImageValidationError(selectedPhoto) : "";
    if (photoValidationError) {
      setPhotoError(photoValidationError);
      return;
    }
    if (selectedPhoto && !photoCrop) {
      setPhotoError("Wait for the photo preview to finish loading, then try again.");
      return;
    }
    const rsvp = {
      id: crypto.randomUUID(),
      name,
      registration_group: crypto.randomUUID(),
      registration_type: registrationType,
      artist_name: registrationType === "artist"
        ? String(formData.get("artist_name") ?? "").trim() || null
        : null,
      instrument: registrationType === "artist"
        ? String(formData.get("instrument") ?? "").trim() || null
        : null,
      band_name: registrationType === "band"
        ? String(formData.get("band_name") ?? "").trim()
        : null,
      band_members: registrationType === "band"
        ? String(formData.get("band_members") ?? "").trim()
        : null,
    };

    setIsSubmitting(true);
    setSubmissionMessage("");
    let rsvpSaved = false;
    let uploadedPhotoPath = "";
    try {
      let photoForUpload = selectedPhoto;
      if (selectedPhoto) {
        try {
          photoForUpload = await cropSquarePhoto(selectedPhoto, photoCrop);
        } catch (error) {
          console.error("RSVP photo crop failed:", error);
          setPhotoError("Couldn’t prepare that photo. Please choose it again and try once more.");
          return;
        }
      }

      const { error } = await supabase.from("rsvps").insert(rsvp);
      if (error) throw error;
      rsvpSaved = true;

      if (photoForUpload) {
        const photoPath = `rsvp-submissions/${rsvp.id}/${crypto.randomUUID()}.${imageTypes[photoForUpload.type]}`;
        const { error: uploadError } = await supabase.storage
          .from("lineup-photos")
          .upload(photoPath, photoForUpload, {
            cacheControl: "3600",
            contentType: photoForUpload.type,
            upsert: false,
          });
        if (uploadError) throw uploadError;
        uploadedPhotoPath = photoPath;

        const { error: attachError } = await supabase.rpc("attach_rsvp_photo", {
          p_rsvp_id: rsvp.id,
          p_object_name: photoPath,
          p_photo_position_x: 50,
          p_photo_position_y: 50,
        });
        if (attachError) throw attachError;
        uploadedPhotoPath = "";
      }

      form.reset();
      setRegistrationType("artist");
      setPhotoFile(null);
      setPhotoError("");
      setSubmissionMessage(
        registrationType === "audience"
          ? "You’re on the list. See you there!"
          : "You’re on the list — your act will appear in the live lineup."
      );
    } catch (error) {
      console.error("RSVP submission failed:", error);
      if (rsvpSaved) {
        if (uploadedPhotoPath) {
          const { error: cleanupError } = await supabase.storage
            .from("lineup-photos")
            .remove([uploadedPhotoPath]);
          if (cleanupError) console.error("Failed RSVP photo cleanup:", cleanupError);
        }
        form.reset();
        setRegistrationType("artist");
        setPhotoFile(null);
        setPhotoError("");
        setSubmissionMessage("Your RSVP was saved, but the photo couldn’t be added. Please contact the organizers if you’d still like it included.");
      } else {
        setSubmissionMessage("Sorry, we couldn’t save your RSVP. Please try again or contact the organizers.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <main id="top">
        <section className="hero section-wrap">
          <div className="hero-copy">
            <p className="eyebrow"><span className="live-dot" /> A night for making music together</p>
            <h1>OPEN MIC.<br /><span>FLOOR’S YOURS.</span></h1>
            <p className="hero-description">
              Not a concert where you just watch. A night where you get up,
              join in, and make the music.
            </p>
            <div className="hero-actions">
              <a className="button button-pink" href="#rsvp">I’m in <ArrowIcon /></a>
              <a className="text-link" href="#about">Get to know the night <span aria-hidden="true">↓</span></a>
            </div>
            <div className="hero-details" aria-label="Event details">
              <div>
                <span className="detail-label">When</span>
                <strong>Next date to be announced</strong>
              </div>
              <div>
                <span className="detail-label">Where</span>
                <strong>Brus &amp; Co Barn</strong>
              </div>
            </div>
          </div>
          <div className="hero-art">
            <div className="art-glow" aria-hidden="true" />
            <div className="poster-frame">
              <img
                src="/images/last-years-poster.jpeg"
                alt="Last year's Open Mic. Floor's Yours. poster, showing friends playing live music at Brus & Co Barn."
              />
              <span className="poster-caption">Last year at the barn <span>↗</span></span>
            </div>
            <span className="art-sticker">YOUR<br />TURN<br /><b>✳</b></span>
          </div>
        </section>

        <section className="intro-section" id="about">
          <div className="section-wrap intro-grid">
            <div>
              <h2>Good music.<br /><em>Good people.</em><br />No pressure.</h2>
              <p className="intro-body">
                Every year, friends and friends-of-friends get together at the
                barn to play a little music. Any instrument, any skill level,
                first-timers very much welcome. Come to play, sing along, dance,
                or just soak it all in.
              </p>
            </div>
            <div className="intro-aside">
              <span className="handwritten">you don’t<br />have to be<br />“good”</span>
              <span className="aside-star" aria-hidden="true">✳</span>
            </div>
          </div>
        </section>

        <section className="program-section section-wrap" id="lineup">
          <div className="section-heading">
            <h2>The lineup<br /><em>so far</em></h2>
          </div>

          {isLoadingLineup && <p className="lineup-message">Loading the live lineup…</p>}
          {!supabase && (
            <p className="lineup-message">The live lineup will appear once registration storage is connected.</p>
          )}
          {lineupError && <p className="lineup-message lineup-error" role="status">{lineupError}</p>}
          {lineupConnectionError && (
            <p className="lineup-message lineup-error" role="status">{lineupConnectionError}</p>
          )}
          {!isLoadingLineup && !lineupError && supabase && lineup.length === 0 && (
            <p className="lineup-message">No acts on the bill just yet. Be the first to sign up!</p>
          )}
          {lineup.length > 0 && (
            <ol className="lineup-list" aria-label="Registered artists and bands">
              {lineup.map((act, index) => {
                const photoUrl = act.photo_path
                  ? supabase.storage.from("lineup-photos").getPublicUrl(act.photo_path).data.publicUrl
                  : null;

                return (
                  <li className="lineup-entry" key={act.id}>
                    <span className="lineup-number">{String(index + 1).padStart(2, "0")}</span>
                    <div className="lineup-entry-copy">
                      <span className="lineup-type">{act.entry_type === "band" ? "Band" : "Artist"}</span>
                      <h3>{act.display_name}</h3>
                      {act.instrument && <p className="lineup-instrument">{act.instrument}</p>}
                      {act.members && <p className="lineup-members">{act.members}</p>}
                    </div>
                    <div className="lineup-photo-frame">
                      {photoUrl
                        ? (
                          <img
                            src={photoUrl}
                            alt={`${act.display_name}`}
                            loading="lazy"
                            style={{
                              objectPosition: `${act.photo_position_x ?? 50}% ${act.photo_position_y ?? 50}%`,
                            }}
                          />
                        )
                        : <span aria-hidden="true">✳</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {SHOW_PROGRAM_LINK && (
            <aside className="program-qr-card" aria-labelledby="program-qr-title">
              <div className="program-qr-copy">
                <p className="eyebrow">During the event</p>
                <h3 id="program-qr-title">Program &amp; lyrics</h3>
                <p>Scan to follow the program and open sing-along lyrics on your phone.</p>
                <a className="button button-pink" href="/program">
                  Open the program <ArrowIcon />
                </a>
              </div>
              <a className="program-qr-link" href="/program" aria-label="Open the program">
                <QRCodeSVG
                  value={`${window.location.origin}/program`}
                  size={144}
                  marginSize={4}
                  level="M"
                  title="Scan to open the program"
                />
              </a>
            </aside>
          )}
        </section>

        <section className="rsvp-section" id="rsvp">
          <div className="section-wrap rsvp-grid">
            <div className="rsvp-copy">
              <h2>Count<br />yourself <em>in.</em></h2>
              <p>
                Sign up solo, register one band at a time, or come enjoy the music.
                If you’re in multiple bands, submit a signup for each.
              </p>
              <div className="rsvp-note"><span aria-hidden="true">✳</span> Friends of every skill level welcome.</div>
            </div>
            <form className="rsvp-form" onSubmit={handleRsvp}>
              <p className="form-kicker">Raise your hand</p>
              <label>
                <span>
                  Your name{" "}<span className="required-marker" aria-hidden="true">*</span>{" "}
                  <span className="field-hint">
                    {registrationType === "artist"
                      ? "Private contact; shown publicly if artist name is blank"
                      : "Private — for the organizers"}
                  </span>
                </span>
                <input name="name" autoComplete="name" placeholder="What should we call you?" required />
              </label>
              <fieldset>
                <legend>
                  How are you joining?{" "}<span className="required-marker" aria-hidden="true">*</span>
                </legend>
                <div className="choice-row registration-choices">
                  <label className="choice">
                    <input
                      type="radio"
                      name="registration_type"
                      value="artist"
                      checked={registrationType === "artist"}
                      onChange={(event) => setRegistrationType(event.target.value)}
                      required
                    />
                    <span>Perform solo</span>
                  </label>
                  <label className="choice">
                    <input
                      type="radio"
                      name="registration_type"
                      value="band"
                      checked={registrationType === "band"}
                      onChange={(event) => setRegistrationType(event.target.value)}
                    />
                    <span>Register a band</span>
                  </label>
                  <label className="choice">
                    <input
                      type="radio"
                      name="registration_type"
                      value="audience"
                      checked={registrationType === "audience"}
                      onChange={(event) => {
                        setRegistrationType(event.target.value);
                        setPhotoFile(null);
                        setPhotoError("");
                        setPhotoCrop(null);
                        setPhotoImageSize(null);
                        photoCropDragRef.current = null;
                      }}
                    />
                    <span>Come to watch</span>
                  </label>
                </div>
              </fieldset>
              {registrationType === "artist" && (
                <>
                  <label>
                    Artist name <span className="field-hint">Defaults to your name</span>
                    <input name="artist_name" maxLength="120" placeholder="Your stage or artist name" />
                  </label>
                  <label>
                    Instrument(s)
                    <input name="instrument" maxLength="120" placeholder="Vocals, guitar, piano…" />
                  </label>
                </>
              )}
              {registrationType === "band" && (
                <>
                  <label>
                    <span>
                      Band name{" "}<span className="required-marker" aria-hidden="true">*</span>
                    </span>
                    <input name="band_name" maxLength="120" placeholder="What’s your band called?" required />
                  </label>
                  <label>
                    <span>
                      Who’s playing?{" "}
                      <span className="field-hint">Include yourself and the rest of the band</span>
                    </span>
                    <textarea
                      name="band_members"
                      maxLength="500"
                      placeholder={"List everyone and their instruments, e.g.\nAlex — vocals\nSam — guitar"}
                      rows="3"
                    />
                  </label>
                </>
              )}
              {registrationType !== "audience" && (
                <div className="rsvp-photo-field">
                  <p className="rsvp-photo-label">Lineup photo <span className="field-hint">Optional</span></p>
                  <label className="organizer-upload rsvp-add-photo">
                    {photoFile ? "Change photo" : "Add a photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isSubmitting}
                      onChange={(event) => {
                        const [file] = event.target.files ?? [];
                        event.target.value = "";
                        if (!file) return;

                        const validationError = getImageValidationError(file);
                        if (validationError) {
                          setPhotoFile(null);
                          setPhotoError(validationError);
                          setPhotoCrop(null);
                          setPhotoImageSize(null);
                          photoCropDragRef.current = null;
                          return;
                        }
                        setPhotoFile(file);
                        setPhotoCrop(null);
                        setPhotoImageSize(null);
                        photoCropDragRef.current = null;
                        setPhotoError("");
                      }}
                    />
                  </label>
                  <p className="rsvp-photo-hint">JPG, PNG, or WebP up to 5 MB. This photo will appear publicly with your act.</p>
                  {photoError && <p className="rsvp-photo-error" role="alert">{photoError}</p>}
                  {photoPreviewUrl && (
                    <div className="rsvp-photo-crop-editor">
                      <p className="rsvp-photo-hint">Drag the square to move it. Drag the corner to resize.</p>
                      <div className="rsvp-crop-stage">
                        <div
                          className="rsvp-crop-frame"
                          ref={photoCropFrameRef}
                          onPointerDown={startPhotoCropDrag}
                          onPointerMove={movePhotoCrop}
                          onPointerUp={() => { photoCropDragRef.current = null; }}
                          onPointerCancel={() => { photoCropDragRef.current = null; }}
                        >
                          <img
                            src={photoPreviewUrl}
                            alt="Photo preview with square crop selection"
                            draggable="false"
                            onLoad={(event) => {
                              const bounds = event.currentTarget.getBoundingClientRect();
                              const minSide = Math.min(bounds.width, bounds.height);
                              setPhotoImageSize({ width: bounds.width, height: bounds.height });
                              setPhotoCrop({
                                x: (bounds.width - minSide * 0.8) / (2 * bounds.width),
                                y: (bounds.height - minSide * 0.8) / (2 * bounds.height),
                                size: 0.8,
                              });
                            }}
                          />
                          {photoCrop && photoImageSize && (
                            <div
                              className="rsvp-crop-selection"
                              role="group"
                              aria-label="Square crop selection. Use arrow keys to move; hold Shift and use arrow keys to resize."
                              tabIndex="0"
                              onKeyDown={nudgePhotoCrop}
                              style={{
                                left: `${photoCrop.x * 100}%`,
                                top: `${photoCrop.y * 100}%`,
                                width: `${photoCrop.size * Math.min(photoImageSize.width, photoImageSize.height)}px`,
                                height: `${photoCrop.size * Math.min(photoImageSize.width, photoImageSize.height)}px`,
                              }}
                            >
                              <span className="rsvp-crop-resize-handle" data-crop-resize="true" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        className="rsvp-photo-remove"
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          setPhotoFile(null);
                          setPhotoError("");
                          setPhotoCrop(null);
                          setPhotoImageSize(null);
                          photoCropDragRef.current = null;
                        }}
                      >
                        Remove photo
                      </button>
                    </div>
                  )}
                </div>
              )}
              <p className="form-disclaimer">
                Artist names (or your name if left blank), instruments, and band lineups appear publicly. Contact names and audience registrations stay private.
              </p>
              <button className="button button-dark" type="submit" disabled={!supabase || isSubmitting}>
                {isSubmitting ? "Saving..." : "Count me in"} <ArrowIcon />
              </button>
              <p className="form-disclaimer">
                {supabase
                  ? "Your registration is saved securely."
                  : "RSVP saving isn’t set up yet. Nothing entered here is sent or saved."}
              </p>
              <p className="form-status" role="status">{submissionMessage}</p>
            </form>
          </div>
        </section>

        <section className="last-call section-wrap">
          <h2>See you <em>at the barn.</em></h2>
        </section>
      </main>

      <footer className="site-footer">
        <a className="wordmark footer-wordmark" href="#top">
          <span className="wordmark-icon" aria-hidden="true">OFY</span>
          <span className="wordmark-text">Open Mic.<br />Floor’s Yours.</span>
        </a>
        <p>Made for music, friends, and trying things.</p>
        <a href="#top" className="back-top">Back to top ↑</a>
      </footer>

    </>
  );
}

const root = createRoot(document.getElementById("root"));
root.render(
  (() => {
    const path = window.location.pathname.replace(/\/+$/, "");
    if (path === "/organize") return <OrganizerPage />;
    if (path === "/program") return <ProgramPage />;
    return <App />;
  })()
);
