import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { supabase } from "./supabaseClient";
import "./styles.css";

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="M4.2 10h11.6M10 4.2l5.8 5.8-5.8 5.8" />
    </svg>
  );
}

function App() {
  const lyricsDialog = useRef(null);
  const [playing, setPlaying] = useState("");
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleRsvp(event) {
    event.preventDefault();
    if (!supabase) {
      setSubmissionMessage("RSVP saving isn’t set up yet. Please check back soon.");
      return;
    }

    const form = event.currentTarget;
    const formData = new FormData(form);
    const playingAnswer = formData.get("playing");
    const rsvp = {
      name: String(formData.get("name")).trim(),
      attendance: formData.get("attendance"),
      playing: playingAnswer,
      performance: playingAnswer === "yes" ? String(formData.get("performance")).trim() : null,
      dinner: formData.get("dinner"),
    };

    setIsSubmitting(true);
    setSubmissionMessage("");
    try {
      const { error } = await supabase.from("rsvps").insert(rsvp);
      if (error) throw error;

      form.reset();
      setPlaying("");
      setSubmissionMessage("You’re on the list. Thanks — your RSVP has been saved.");
    } catch (error) {
      console.error("RSVP submission failed:", error);
      setSubmissionMessage("Sorry, we couldn’t save your RSVP. Please try again or contact the organizers.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <a className="wordmark" href="#top" aria-label="Open Mic. Floor's Yours. home">
          <span className="wordmark-icon" aria-hidden="true">OFY</span>
          <span className="wordmark-text">Open Mic.<br />Floor’s Yours.</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#about">The night</a>
          <a href="#program">Program</a>
          <a href="#rsvp">Join us</a>
        </nav>
        <a className="header-cta" href="#rsvp">Save your spot <ArrowIcon /></a>
      </header>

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
            <span className="art-note">NO EXPERIENCE<br />NEEDED</span>
          </div>
          <a className="scroll-cue" href="#about" aria-label="Scroll to learn more">
            <span /> Scroll to feel the vibe
          </a>
        </section>

        <section className="intro-section" id="about">
          <div className="section-wrap intro-grid">
            <p className="eyebrow">The whole point</p>
            <div>
              <h2>Good music.<br /><em>Good people.</em><br />No pressure.</h2>
              <p className="intro-body">
                Every year, friends and friends-of-friends get together at the
                barn to play a little music. Any instrument, any skill level,
                first-timers very much welcome. Come to play, sing along, dance,
                or just soak it all in.
              </p>
              <a className="text-link text-link-light" href="#rsvp">There’s a place for you <ArrowIcon /></a>
            </div>
            <div className="intro-aside">
              <span className="handwritten">you don’t<br />have to be<br />“good”</span>
              <span className="aside-star" aria-hidden="true">✳</span>
            </div>
          </div>
        </section>

        <section className="program-section section-wrap" id="program">
          <div className="section-heading">
            <div>
              <p className="eyebrow">The night, in notes</p>
              <h2>A little structure.<br /><em>A lot of surprises.</em></h2>
            </div>
            <p className="section-description">
              The line-up will take shape as people sign up. On the night,
              tap a song to open its singalong lyrics.
            </p>
          </div>

          <div className="program-preview">
            <div className="program-marker"><span>01</span><i /></div>
            <div className="program-card">
              <div className="program-card-top">
                <span className="tag">SINGALONG PREVIEW</span>
                <span className="preview-label">Demo</span>
              </div>
              <div className="program-card-body">
                <div>
                  <h3>Your song goes here</h3>
                  <p>Performer and instrument will be listed here</p>
                </div>
                <button
                  className="lyrics-button"
                  type="button"
                  onClick={() => lyricsDialog.current?.showModal()}
                >
                  Preview lyrics <ArrowIcon />
                </button>
              </div>
            </div>
          </div>
          <p className="program-footnote">The real programme will appear here closer to the event.</p>
        </section>

        <section className="rsvp-section" id="rsvp">
          <div className="section-wrap rsvp-grid">
            <div className="rsvp-copy">
              <p className="eyebrow"><span className="live-dot" /> Pull up a chair</p>
              <h2>Count<br />yourself <em>in.</em></h2>
              <p>
                Coming for the music, the meal, or both? Let us know what
                you’re thinking. Plans can change; this is just a first hello.
              </p>
              <div className="rsvp-note"><span aria-hidden="true">✳</span> Friends of every skill level welcome.</div>
            </div>
            <form className="rsvp-form" onSubmit={handleRsvp}>
              <p className="form-kicker">Raise your hand</p>
              <label>
                Your name
                <input name="name" autoComplete="name" placeholder="What should we call you?" required />
              </label>
              <label>
                Are you coming?
                <select name="attendance" defaultValue="" required>
                  <option value="" disabled>Choose one</option>
                  <option value="yes">Yes, count me in</option>
                  <option value="maybe">Maybe — still figuring it out</option>
                  <option value="no">Sorry, I can’t make it</option>
                </select>
              </label>
              <fieldset>
                <legend>Want to play something?</legend>
                <div className="choice-row">
                  <label className="choice">
                    <input
                      type="radio"
                      name="playing"
                      value="yes"
                      checked={playing === "yes"}
                      onChange={(event) => setPlaying(event.target.value)}
                      required
                    />
                    <span>Yes, I’m up for it</span>
                  </label>
                  <label className="choice">
                    <input
                      type="radio"
                      name="playing"
                      value="not-sure"
                      checked={playing === "not-sure"}
                      onChange={(event) => setPlaying(event.target.value)}
                    />
                    <span>Maybe / just singing</span>
                  </label>
                </div>
              </fieldset>
              {playing === "yes" && (
                <label>
                  What might you play?
                  <input name="performance" placeholder="Instrument, song, or idea" required />
                </label>
              )}
              <label>
                Joining for dinner?
                <select name="dinner" defaultValue="" required>
                  <option value="" disabled>Choose one</option>
                  <option value="yes">Yes, save me a plate</option>
                  <option value="no">No, thanks</option>
                  <option value="unsure">Not sure yet</option>
                </select>
              </label>
              <button className="button button-dark" type="submit" disabled={!supabase || isSubmitting}>
                {isSubmitting ? "Saving..." : "Send my RSVP"} <ArrowIcon />
              </button>
              <p className="form-disclaimer">
                {supabase
                  ? "Your response is visible to the event organizers only."
                  : "RSVP saving isn’t set up yet. Nothing entered here is sent or saved."}
              </p>
              <p className="form-status" role="status">{submissionMessage}</p>
            </form>
          </div>
        </section>

        <section className="last-call section-wrap">
          <p className="eyebrow">Bring your people</p>
          <h2>See you <em>at the barn.</em></h2>
          <a className="button button-pink" href="#rsvp">I’ll be there <ArrowIcon /></a>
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

      <dialog
        className="lyrics-dialog"
        ref={lyricsDialog}
        aria-labelledby="lyrics-title"
        onClick={(event) => {
          if (event.target === lyricsDialog.current) lyricsDialog.current.close();
        }}
      >
        <form method="dialog">
          <button className="dialog-close" aria-label="Close lyrics preview">×</button>
        </form>
        <p className="eyebrow">Sing it together</p>
        <h2 id="lyrics-title">Lyrics, up close.</h2>
        <p className="dialog-copy">
          On the night, song lyrics will appear here in a big, easy-to-read
          format. We’ll add lyrics that performers have permission to share.
        </p>
        <div className="lyrics-placeholder">Your song’s words<br />will live here.</div>
        <p className="dialog-note">This is a preview card, not a real song.</p>
      </dialog>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
