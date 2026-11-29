import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

function createSong() {
  return { id: crypto.randomUUID(), title: "", sing_along: false, lyrics: "" };
}

function orderedItems(items) {
  return [...items].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}

function usePublicProgram() {
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(Boolean(supabase));
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;
    let isActive = true;

    async function loadProgram() {
      const { data, error } = await supabase
        .from("program_items")
        .select("id, position, entry_type, act_name, songs, created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (!isActive) return;
      if (error) {
        console.error("Program load failed:", error);
        setErrorMessage("The program couldn’t be loaded. Run the latest Supabase schema, then try again.");
      } else {
        setItems(data ?? []);
        setErrorMessage("");
      }
      setIsLoading(false);
    }

    const channel = supabase
      .channel("public-program")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lineup_revision" }, loadProgram)
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Program live updates failed:", status);
        }
      });

    void loadProgram();
    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  return { items: orderedItems(items), isLoading, errorMessage };
}

function SiteHeader() {
  return (
    <header className="site-header program-site-header">
      <a className="wordmark" href="/" aria-label="Open Mic. Floor's Yours. home">
        <span className="wordmark-icon" aria-hidden="true">OFY</span>
        <span className="wordmark-text">Open Mic.<br />Floor’s Yours.</span>
      </a>
      <nav className="main-nav" aria-label="Main navigation">
        <a href="/#about">The night</a>
        <a href="/program" aria-current="page">Program</a>
        <a href="/#rsvp">Join us</a>
      </nav>
      <a className="header-cta" href="/#rsvp">Save your spot</a>
    </header>
  );
}

export default function ProgramPage() {
  const { items, isLoading, errorMessage } = usePublicProgram();

  return (
    <>
      <SiteHeader />
      <main className="program-page">
        <section className="program-page-hero">
          <h1>The <em>program.</em></h1>
          <p>Acts, songs, sing-alongs, and a little breathing room in between.</p>
        </section>

        <section className="program-page-content" aria-label="Program for the night">
          {isLoading && <p className="lineup-message">Loading the program…</p>}
          {!supabase && <p className="lineup-message">The program will appear once registration storage is connected.</p>}
          {errorMessage && <p className="lineup-message lineup-error" role="status">{errorMessage}</p>}
          {!isLoading && !errorMessage && supabase && items.length === 0 && (
            <p className="lineup-message">The program is taking shape. Check back soon.</p>
          )}
          {items.length > 0 && (
            <ol className="night-program">
              {items.map((item, index) => (
                <li className={`night-program-item${item.entry_type === "break" ? " night-program-break" : ""}`} key={item.id}>
                  {item.entry_type === "break" ? (
                    <div className="break-round">
                      <span className="program-item-number">{String(index + 1).padStart(2, "0")}</span>
                      <h2>{item.act_name}</h2>
                      <span className="break-round-caption">Take a breath, grab a drink</span>
                    </div>
                  ) : (
                    <article className="program-performance">
                      <span className="program-item-number">{String(index + 1).padStart(2, "0")}</span>
                      <div className="program-performance-content">
                        <p className="program-act-label">On stage</p>
                        <h2>{item.act_name}</h2>
                        <ol className="program-song-list">
                          {(Array.isArray(item.songs) ? item.songs : []).map((song, songIndex) => (
                            <li className="program-song" key={song.id ?? `${item.id}-${songIndex}`}>
                              <div className="program-song-heading">
                                <span>{song.title}</span>
                                {song.sing_along && <span className="singalong-badge">Sing along</span>}
                              </div>
                              {song.sing_along && song.lyrics && (
                                <details className="singalong-lyrics">
                                  <summary>Open lyrics <span aria-hidden="true">↓</span></summary>
                                  <div className="lyrics-card">
                                    <p className="lyrics-text">{song.lyrics}</p>
                                  </div>
                                </details>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    </article>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
        <footer className="program-page-footer">
          <a className="button button-pink" href="/#rsvp">Join us <span aria-hidden="true">↗</span></a>
          <a className="back-top" href="/">Back to the event page ↑</a>
        </footer>
      </main>
    </>
  );
}

function ProgramItemEditor({ item, index, count, onSave, onDelete, onMove, onPublish }) {
  const [actName, setActName] = useState(item.act_name);
  const [songs, setSongs] = useState(Array.isArray(item.songs) ? item.songs : []);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    setActName(item.act_name);
    setSongs(Array.isArray(item.songs) ? item.songs : []);
  }, [item.act_name, item.songs]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (item.entry_type === "performance") {
      const invalidSongIndex = songs.findIndex((song) => (
        !song.title.trim() || (song.sing_along && !song.lyrics.trim())
      ));
      if (invalidSongIndex !== -1) {
        setFormError(`Complete the title${songs[invalidSongIndex].sing_along ? " and lyrics" : ""} for song ${invalidSongIndex + 1}.`);
        return;
      }
    }

    setIsSaving(true);
    setFormError("");
    await onSave(item.id, {
      act_name: actName.trim(),
      songs: item.entry_type === "performance"
        ? songs.map((song) => ({
          id: song.id ?? crypto.randomUUID(),
          title: song.title.trim(),
          sing_along: Boolean(song.sing_along),
          lyrics: song.sing_along ? song.lyrics.trim() : null,
        }))
        : [],
    });
    setIsSaving(false);
  }

  return (
    <article className={`program-editor-item${item.is_published ? "" : " program-editor-item-hidden"}`}>
      <div className="program-editor-item-top">
        <span className="program-editor-kind">{item.entry_type === "break" ? "Break round" : "Performance"}</span>
        <div className="program-editor-order">
          <button type="button" onClick={() => onMove(item.id, -1)} disabled={index === 0} aria-label="Move item up">↑</button>
          <button type="button" onClick={() => onMove(item.id, 1)} disabled={index === count - 1} aria-label="Move item down">↓</button>
        </div>
      </div>
      <form className="program-editor-form" onSubmit={handleSubmit}>
        {formError && <p className="program-form-error" role="alert">{formError}</p>}
        <label>
          {item.entry_type === "break" ? "Break title" : "Artist or band"}
          <input
            value={actName}
            maxLength="160"
            onChange={(event) => setActName(event.target.value)}
            required
          />
        </label>
        {item.entry_type === "performance" && (
          <div className="program-editor-songs">
            <h4>Songs</h4>
            {songs.map((song, songIndex) => (
              <div className="program-editor-song" key={song.id ?? songIndex}>
                <label>
                  Song {songIndex + 1}
                  <input
                    value={song.title}
                    maxLength="160"
                    onChange={(event) => setSongs((current) => current.map((entry, entryIndex) => (
                      entryIndex === songIndex ? { ...entry, title: event.target.value } : entry
                    )))}
                    required
                  />
                </label>
                <label className="program-singalong-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(song.sing_along)}
                    onChange={(event) => setSongs((current) => current.map((entry, entryIndex) => (
                      entryIndex === songIndex
                        ? { ...entry, sing_along: event.target.checked, lyrics: event.target.checked ? entry.lyrics : "" }
                        : entry
                    )))}
                  />
                  Sing-along (add lyrics)
                </label>
                {song.sing_along && (
                  <label>
                    Lyrics
                    <textarea
                      value={song.lyrics ?? ""}
                      maxLength="10000"
                      rows="5"
                      onChange={(event) => setSongs((current) => current.map((entry, entryIndex) => (
                        entryIndex === songIndex ? { ...entry, lyrics: event.target.value } : entry
                      )))}
                      required
                    />
                  </label>
                )}
                {songs.length > 1 && (
                  <button
                    className="program-remove-song"
                    type="button"
                    onClick={() => setSongs((current) => current.filter((_, entryIndex) => entryIndex !== songIndex))}
                  >
                    Remove song
                  </button>
                )}
              </div>
            ))}
            <button className="program-add-song" type="button" onClick={() => setSongs((current) => [...current, createSong()])}>
              + Add another song
            </button>
          </div>
        )}
        <div className="program-editor-actions">
          <button className="button button-pink" type="submit" disabled={isSaving}>
            {isSaving ? "Saving…" : "Save changes"}
          </button>
          <button className="program-publish-toggle" type="button" onClick={() => onPublish(item)}>
            {item.is_published ? "Hide from public" : "Publish"}
          </button>
          <button className="program-delete" type="button" onClick={() => onDelete(item)}>
            Remove
          </button>
        </div>
      </form>
    </article>
  );
}

export function ProgramEditor() {
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [entryType, setEntryType] = useState("performance");
  const [actName, setActName] = useState("");
  const [songs, setSongs] = useState(() => [createSong()]);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    let isActive = true;
    async function loadItems() {
      const { data, error } = await supabase
        .from("program_items")
        .select("id, position, entry_type, act_name, songs, is_published, created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (!isActive) return;
      if (error) {
        console.error("Organizer program load failed:", error);
        setLoadError("Couldn’t load the program. Apply the latest Supabase schema and try again.");
      } else {
        setItems(orderedItems(data ?? []));
        setLoadError("");
      }
      setIsLoading(false);
    }

    const channel = supabase
      .channel("organizer-program")
      .on("postgres_changes", { event: "*", schema: "public", table: "program_items" }, loadItems)
      .subscribe();
    void loadItems();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  async function addItem(event) {
    event.preventDefault();
    const entrySongs = entryType === "performance"
      ? songs.map((song) => ({
        id: song.id,
        title: song.title.trim(),
        sing_along: Boolean(song.sing_along),
        lyrics: song.sing_along ? song.lyrics.trim() : null,
      }))
      : [];

    if (!actName.trim()) {
      setNotice("Add an artist, band, or break title.");
      return;
    }
    const invalidSongIndex = entrySongs.findIndex((song) => (
      !song.title || (song.sing_along && !song.lyrics)
    ));
    if (invalidSongIndex !== -1) {
      setNotice(`Complete the title${entrySongs[invalidSongIndex].sing_along ? " and lyrics" : ""} for song ${invalidSongIndex + 1}.`);
      return;
    }

    setIsAdding(true);
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("program_items")
        .insert({
          position: items.reduce((maxPosition, item) => Math.max(maxPosition, item.position), 0) + 1,
          entry_type: entryType,
          act_name: actName.trim(),
          songs: entrySongs,
        })
        .select("id, position, entry_type, act_name, songs, is_published, created_at")
        .single();
      if (error) throw error;

      setItems((current) => orderedItems([...current, data]));
      setActName("");
      setSongs([createSong()]);
      setNotice(`${entryType === "break" ? "Break round" : "Performance"} added to the program.`);
    } catch (error) {
      console.error("Program item creation failed:", error);
      setNotice("Couldn’t add that item. Please try again.");
    } finally {
      setIsAdding(false);
    }
  }

  async function saveItem(id, changes) {
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("program_items")
        .update({ ...changes, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id, position, entry_type, act_name, songs, is_published, created_at")
        .single();
      if (error) throw error;
      setItems((current) => current.map((item) => (item.id === id ? data : item)));
      setNotice("Program item saved.");
    } catch (error) {
      console.error("Program item update failed:", error);
      setNotice("Couldn’t save that program item. Please try again.");
    }
  }

  async function removeItem(item) {
    if (!window.confirm(`Remove "${item.act_name}" from the program?`)) return;
    setNotice("");
    const { error } = await supabase.from("program_items").delete().eq("id", item.id);
    if (error) {
      console.error("Program item removal failed:", error);
      setNotice("Couldn’t remove that item. Please try again.");
      return;
    }
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    setNotice("Program item removed.");
  }

  async function moveItem(id, direction) {
    setNotice("");
    const { error } = await supabase.rpc("move_program_item", {
      p_item_id: id,
      p_direction: direction,
    });
    if (error) {
      console.error("Program reordering failed:", error);
      setNotice("Couldn’t reorder the program. Please try again.");
      return;
    }
    const { data, error: reloadError } = await supabase
      .from("program_items")
      .select("id, position, entry_type, act_name, songs, is_published, created_at")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    if (reloadError) {
      console.error("Program reload after reorder failed:", reloadError);
      setNotice("The order was changed, but the list couldn’t be refreshed.");
      return;
    }
    setItems(orderedItems(data ?? []));
    setNotice("Program order updated.");
  }

  async function togglePublished(item) {
    const { data, error } = await supabase
      .from("program_items")
      .update({ is_published: !item.is_published, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .select("id, is_published")
      .single();
    if (error) {
      console.error("Program publication update failed:", error);
      setNotice("Couldn’t change program visibility. Please try again.");
      return;
    }
    setItems((current) => current.map((entry) => (
      entry.id === item.id ? { ...entry, is_published: data.is_published } : entry
    )));
    setNotice(data.is_published ? "Program item published." : "Program item hidden from visitors.");
  }

  function updateNewSong(index, changes) {
    setSongs((current) => current.map((song, songIndex) => (
      songIndex === index ? { ...song, ...changes } : song
    )));
  }

  return (
    <section className="program-manager" aria-labelledby="program-manager-title">
      <div className="program-manager-heading">
        <div>
          <p className="eyebrow">The evening, in order</p>
          <h2 id="program-manager-title">Program editor</h2>
        </div>
        <a href="/program" target="_blank" rel="noreferrer">View public page ↗</a>
      </div>
      <p className="program-manager-intro">
        Add performances with one or more songs, mark sing-alongs and add their lyrics, or add a break round.
      </p>
      {notice && <p className="organizer-message" role="status">{notice}</p>}
      {loadError && <p className="organizer-message organizer-error" role="status">{loadError}</p>}
      {!loadError && (
        <>
          <form className="program-add-form" onSubmit={addItem}>
            <label>
              Add to program
              <select value={entryType} onChange={(event) => setEntryType(event.target.value)}>
                <option value="performance">Artist or band</option>
                <option value="break">Break round</option>
              </select>
            </label>
            <label>
              {entryType === "break" ? "Break title" : "Artist or band"}
              <input
                value={actName}
                maxLength="160"
                placeholder={entryType === "break" ? "Break" : "Who’s performing?"}
                onChange={(event) => setActName(event.target.value)}
                required
              />
            </label>
            {entryType === "performance" && (
              <div className="program-editor-songs">
                <h4>Songs</h4>
                {songs.map((song, index) => (
                  <div className="program-editor-song" key={song.id}>
                    <label>
                      Song {index + 1}
                      <input
                        value={song.title}
                        maxLength="160"
                        onChange={(event) => updateNewSong(index, { title: event.target.value })}
                        required
                      />
                    </label>
                    <label className="program-singalong-toggle">
                      <input
                        type="checkbox"
                        checked={song.sing_along}
                        onChange={(event) => updateNewSong(index, {
                          sing_along: event.target.checked,
                          lyrics: event.target.checked ? song.lyrics : "",
                        })}
                      />
                      Sing-along (add lyrics)
                    </label>
                    {song.sing_along && (
                      <label>
                        Lyrics
                        <textarea
                          value={song.lyrics}
                          maxLength="10000"
                          rows="5"
                          onChange={(event) => updateNewSong(index, { lyrics: event.target.value })}
                          required
                        />
                      </label>
                    )}
                    {songs.length > 1 && (
                      <button
                        className="program-remove-song"
                        type="button"
                        onClick={() => setSongs((current) => current.filter((_, songIndex) => songIndex !== index))}
                      >
                        Remove song
                      </button>
                    )}
                  </div>
                ))}
                <button className="program-add-song" type="button" onClick={() => setSongs((current) => [...current, createSong()])}>
                  + Add another song
                </button>
              </div>
            )}
            <button className="button button-pink" type="submit" disabled={isAdding}>
              {isAdding ? "Adding…" : "Add to program"}
            </button>
          </form>
          <div className="program-manager-list">
            <h3>Program order</h3>
            {isLoading && <p className="organizer-message">Loading program…</p>}
            {!isLoading && items.length === 0 && <p className="organizer-message">No program items yet.</p>}
            {orderedItems(items).map((item, index, ordered) => (
              <ProgramItemEditor
                key={item.id}
                item={item}
                index={index}
                count={ordered.length}
                onSave={saveItem}
                onDelete={removeItem}
                onMove={moveItem}
                onPublish={togglePublished}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
