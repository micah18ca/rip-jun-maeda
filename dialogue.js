// Load this as a regular script and add <dialogue-box hidden></dialogue-box> to the scene.
// Link font.css for the site's font. Call start() with { speaker, text } lines and
// { options: [{ text, onSelect }] } menus. Use line.before for a scene transition.
// Set line.sfx to a sound file to play beside the typing and background audio.
// Set line.voice to use a different typing sound for that line.
(() => {
  const assetUrl = (path) => new URL(path, scriptUrl).href;
  const scriptUrl = document.currentScript.src;
  const template = document.createElement("template");
  template.innerHTML = `
  <style>
    :host {
      display: block;
      position: fixed;
      inset-inline: 0;
      inset-block-end: 0;
      width: min(61.1%, 115dvh);
      margin-inline: auto;
      margin-block-end: max(0.8dvh, env(safe-area-inset-bottom));
      font-family: var(--site-font, monospace);
    }

    :host([hidden]),
    .advance[hidden] {
      display: none;
    }

    .presentation.is-concealed {
      opacity: 0;
      pointer-events: none;
    }

    .dialogue {
      --dialogue-inline-padding: clamp(16px, 3.2vw, 55px);
      position: relative;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-height: 6.5rem;
      aspect-ratio: 1017 / 282;
      padding: clamp(14px, 2vw, 38px) var(--dialogue-inline-padding) clamp(10px, 1.5vw, 28px);
      background: url("${assetUrl("images/textbox.png")}") center / 100% 100% no-repeat;
      color: #3b1935;
      animation: fade-in 750ms ease-in-out var(--dialogue-intro-delay, 0ms) both;
    }

    :host([data-instant]) .dialogue {
      animation: none;
    }

    .speaker {
      position: absolute;
      inset-inline-start: clamp(12px, 1.5vw, 28px);
      inset-block-end: 100%;
      margin: 0 0 0.05em;
      color: #fff;
      font-size: clamp(1.25rem, 2.75vw, 2.75rem);
      line-height: 1;
    }

    .dialogue-text,
    .choices {
      margin: 0;
      font-size: clamp(1rem, min(2.7vw, 5dvh), 2.6rem);
      line-height: 1.2;
      text-align: left;
      overflow-wrap: anywhere;
    }

    .glyph {
      opacity: 0;
    }

    .glyph.is-visible {
      opacity: 1;
      animation: fade-in 20ms linear both;
    }

    .dialogue[data-ready] .glyph {
      opacity: 1;
      animation: none;
    }

    .choices {
      display: grid;
      gap: 0.5em;
      min-inline-size: 0;
      padding: 0;
      border: 0;
    }

    .choices[hidden] {
      display: none;
    }

    .choice {
      justify-self: start;
      max-width: 100%;
      border: 0;
      padding: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .choice:hover,
    .choice:focus-visible,
    .choice[aria-pressed="true"] {
      text-decoration: underline;
      text-underline-offset: 0.16em;
    }

    .end-heart {
      display: block;
      align-self: flex-end;
      width: clamp(24px, 4.8%, 54px);
      height: auto;
      margin-block-start: auto;
      margin-inline-end: calc(clamp(7px, 1vw, 20px) - var(--dialogue-inline-padding));
      visibility: hidden;
      image-rendering: pixelated;
    }

    .dialogue[data-ready] .end-heart {
      visibility: visible;
    }

    .advance {
      position: fixed;
      inset: 0;
      z-index: 1;
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
    }

    .advance[aria-disabled="false"] {
      cursor: pointer;
    }

    .advance:focus-visible {
      outline: 2px solid #fff;
      outline-offset: -4px;
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    @media (max-width: 680px), (max-aspect-ratio: 1/1) {
      :host {
        width: calc(100% - 24px);
        margin-block-end: max(12px, env(safe-area-inset-bottom));
      }
    }

    @keyframes fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
      .dialogue,
      .glyph.is-visible {
        animation: none;
      }
    }
  </style>
  <div class="presentation">
    <div class="dialogue">
      <p class="speaker" aria-hidden="true" hidden></p>
      <p class="dialogue-text" aria-hidden="true"></p>
      <fieldset class="choices" aria-label="Choose an option" hidden></fieldset>
      <img class="end-heart" src="${assetUrl("images/endheart.png")}" width="131" height="119" alt="">
    </div>
    <p class="visually-hidden" role="status" aria-atomic="true"></p>
  </div>
  <button class="advance" type="button" aria-label="Continue dialogue" aria-disabled="true"></button>
  <audio class="voice" src="${assetUrl("sounds/speak_user.mp3")}" preload="auto"></audio>
  <audio class="hover-sound" src="${assetUrl("sounds/bedeep.mp3")}" preload="auto"></audio>
  <audio class="choose-sound" src="${assetUrl("sounds/choose.mp3")}" preload="auto"></audio>
  `;

  function restartSound(audio) {
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }

  async function settleWithin(promise, milliseconds) {
    let timer;
    try {
      const deadline = new Promise((resolve) => { timer = window.setTimeout(resolve, milliseconds); });
      await Promise.race([promise, deadline]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function waitForFade(animation) {
    if (!animation) return;

    const endTime = animation.effect?.getComputedTiming().endTime;
    const finite = Number.isFinite(endTime);
    await settleWithin(animation.finished.catch(() => {}), finite ? endTime + 250 : 3000);
    if (finite && (animation.playState === "running" || animation.playState === "paused")) {
      animation.finish();
    }
  }

  const sceneTransitionDuration = 2000;
  const seamlessNavigationDelay = 2000;
  const characterSlideDuration = 2000;
  const characterShakeDuration = 1000;
  const typingInterval = 1000;
  const backgroundMusicVolume = 0.5;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sceneStyles = document.createElement("style");
  sceneStyles.textContent = `
    body:has(.dialogue-scene) { margin: 0; background: #000; }
    .dialogue-scene {
      position: relative;
      isolation: isolate;
      min-height: 100vh;
      min-height: 100dvh;
      overflow: hidden;
    }
    .dialogue-scene-background {
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .dialogue-scene-character {
      --character-bottom: max(5rem, calc(min(16.94vw, 31.89dvh) - 1.5dvh));
      position: absolute;
      inset-block-end: var(--character-bottom);
      inset-inline-start: 50%;
      transform: translateX(-50%) scale(0.94);
      transform-origin: center bottom;
      width: auto;
      height: auto;
      max-width: 80vw;
      max-height: min(76dvh, calc(98dvh - var(--character-bottom)));
      object-fit: contain;
      image-rendering: pixelated;
    }

    .dialogue-scene img[hidden] { display: none; }
    .dialogue-scene > dialogue-box { z-index: 2; }

    .dialogue-scene-blackout {
      position: absolute;
      inset: 0;
      z-index: 1;
      background: #000;
      opacity: 0;
      pointer-events: none;
    }

    .dialogue-scene-error {
      position: absolute;
      inset-inline: 1rem;
      inset-block-end: 1rem;
      color: #fff;
      text-align: center;
    }

    @media (max-width: 680px), (max-aspect-ratio: 1/1) {
      .dialogue-scene-character { --character-bottom: max(6rem, calc(27.73vw - 0.5rem)); }
    }
  `;
  document.head.append(sceneStyles);

  async function fadeElement(element, from, to, duration) {
    element.style.opacity = String(to);
    if (!duration || reducedMotion.matches) return;

    const animation = element.animate([{ opacity: from }, { opacity: to }], {
      duration, easing: "ease-in-out", fill: "both"
    });
    await waitForFade(animation);
    animation.cancel();
  }

  function loadSceneImage(path, alt) {
    return new Promise((resolve) => {
      const image = new Image();
      image.className = "dialogue-scene-background";
      image.alt = alt ?? "";
      const finish = (loaded) => {
        window.clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        if (!loaded) image.removeAttribute("src");
        resolve(loaded ? image : null);
      };
      const timer = window.setTimeout(() => finish(false), 2000);
      image.onload = () => finish(image.naturalWidth > 0);
      image.onerror = () => finish(false);
      image.src = assetUrl(path);
    });
  }

  function setTrackVolume(track, volume) {
    if (track.gain) track.gain.gain.value = volume;
    else track.audio.volume = volume;
  }

  function fadeOutMusic(track) {
    return new Promise((resolve) => {
      const start = performance.now();
      const volume = track.gain?.gain.value ?? track.audio.volume;
      let frame;
      window.setTimeout(() => {
        window.cancelAnimationFrame(frame);
        setTrackVolume(track, 0);
        track.audio.pause();
        resolve();
      }, sceneTransitionDuration);
      const update = () => {
        const progress = Math.min(1, (performance.now() - start) / sceneTransitionDuration);
        setTrackVolume(track, volume * (1 - progress));
        if (progress < 1) frame = window.requestAnimationFrame(update);
      };
      frame = window.requestAnimationFrame(update);
    });
  }

  class SceneMusic {
    #context;
    #current = null;
    #pending = null;
    #prepared = null;
    #switching = null;
    #gesture;

    #createTrack(src, volume = backgroundMusicVolume) {
      const audio = new Audio(src);
      audio.preload = "auto";
      audio.loop = true;
      audio.volume = volume;
      return { audio, volume, source: null, gain: null, primed: false };
    }

    #dispose(track) {
      if (!track) return;
      track.audio.pause();
      track.source?.disconnect();
      track.gain?.disconnect();
    }

    #routeTrack(track, volume) {
      if (typeof AudioContext !== "function" || location.protocol === "file:" ||
          new URL(track.audio.src).origin !== location.origin) return;

      try {
        this.#context ??= new AudioContext();
        const gain = this.#context.createGain();
        gain.gain.value = volume;
        const source = this.#context.createMediaElementSource(track.audio);
        source.connect(gain);
        gain.connect(this.#context.destination);
        track.gain = gain;
        track.source = source;
        track.audio.volume = 1;
      } catch {
        return;
      }
      this.#context.resume().catch(() => {});
    }

    prime(path, { restart = false } = {}) {
      const src = assetUrl(path);
      if (this.#prepared?.audio.src === src) return;
      if (!restart && [this.#pending, this.#current].some((track) => track?.audio.src === src)) return;
      this.#dispose(this.#prepared);
      const track = this.#createTrack(src);
      this.#prepared = track;
      track.primed = true;

      // Start on the user's click. Keep the media output silent until the scene is visible.
      this.#routeTrack(track, 0);
      if (!track.gain) track.audio.muted = true;
      track.audio.play().catch(() => {});
    }

    set(path, { volume } = {}) {
      const src = path ? assetUrl(path) : null;
      const requested = this.#switching ? this.#pending : this.#current;
      if ((requested?.audio.src ?? null) === src) {
        if (requested && volume !== undefined) {
          requested.volume = volume;
          if (!requested.primed) setTrackVolume(requested, volume);
        }
        return this.#switching ?? Promise.resolve();
      }

      let next = null;
      if (src) {
        if (this.#prepared?.audio.src === src) {
          next = this.#prepared;
          this.#prepared = null;
          if (volume !== undefined) next.volume = volume;
        } else {
          next = this.#createTrack(src, volume);
        }
      }
      this.#gesture?.abort();

      if (this.#switching) {
        this.#dispose(this.#pending);
        this.#pending = next;
        return this.#switching;
      }

      if (!this.#current || this.#current.audio.paused) {
        this.#dispose(this.#current);
        this.#current = next;
        this.#playCurrent();
        return Promise.resolve();
      }

      this.#pending = next;
      const switching = fadeOutMusic(this.#current).then(() => {
        if (this.#switching !== switching) return;
        this.#dispose(this.#current);
        this.#current = this.#pending;
        this.#pending = null;
        this.#switching = null;
        this.#playCurrent();
      });
      this.#switching = switching;
      return switching;
    }

    cut() {
      this.#gesture?.abort();
      for (const track of [this.#current, this.#pending, this.#prepared]) this.#dispose(track);
      this.#current = null;
      this.#pending = null;
      this.#prepared = null;
      this.#switching = null;
    }

    #playCurrent() {
      const track = this.#current;
      if (!track) return;
      if (!track.gain) this.#routeTrack(track, track.volume);
      else if (this.#context.state !== "running") this.#context.resume().catch(() => {});
      if (track.primed) {
        track.primed = false;
        track.audio.currentTime = 0;
        setTrackVolume(track, track.volume);
        track.audio.muted = false;
      }
      track.audio.play().then(
        () => {
          if (track.gain && this.#context.state === "suspended") this.#retryOnGesture(track);
        },
        (error) => {
          if (error.name === "NotAllowedError") this.#retryOnGesture(track);
        }
      );
    }

    #retryOnGesture(track) {
      if (this.#current !== track || this.#switching) return;
      this.#gesture?.abort();
      const gesture = new AbortController();
      this.#gesture = gesture;
      const retry = () => {
        gesture.abort();
        this.#playCurrent();
      };
      window.addEventListener("click", retry, { signal: gesture.signal });
      window.addEventListener("keydown", retry, { signal: gesture.signal });
    }
  }

  // Background accepts a path or { src, fallback, alt }. Music accepts a looping track path.
  // Use setBackground() in a line's before callback or setMusic() to cue another song.
  class DialogueScene {
    #stage;
    #dialogue;
    #music;
    #openingMusic;
    #openingBackground;
    #background = null;
    #blackout;
    #backgroundRequest = 0;
    #exiting = false;

    constructor(stage, { background = null, color = "#1f1526", music = null } = {}) {
      this.#stage = stage;
      this.#dialogue = stage.querySelector("dialogue-box");
      if (!this.#dialogue) throw new Error("A dialogue scene needs a <dialogue-box>.");
      this.#openingBackground = background;
      this.#openingMusic = music;
      this.#music = new SceneMusic();
      stage.classList.add("dialogue-scene");
      stage.style.backgroundColor = color;
      stage.style.opacity = "0";
    }

    // Use instant for a continuation with no stage or textbox fade.
    async enter(lines, { background = this.#openingBackground, music = this.#openingMusic, instant = false } = {}) {
      this.#exiting = false;
      await this.setBackground(background, 0);
      if (this.#exiting) return;
      await fadeElement(this.#stage, 0, 1, instant ? 0 : sceneTransitionDuration);
      if (this.#exiting) return;
      this.setMusic(music);
      await this.#dialogue.start(lines, { instant });
    }

    async setBackground(background, duration = 1000) {
      const request = ++this.#backgroundRequest;
      const details = typeof background === "string" ? { src: background } : background;
      let image = null;
      if (details) {
        image = await loadSceneImage(details.src, details.alt);
        if (request !== this.#backgroundRequest || this.#exiting) return;
        if (!image && details.fallback) image = await loadSceneImage(details.fallback, details.alt);
      }
      if (request !== this.#backgroundRequest || this.#exiting) return;
      if (details && !image) {
        console.warn("The scene background could not load. Continuing with the existing backdrop.");
        return;
      }

      const previous = this.#background;
      this.#background = image;
      if (image) {
        this.#stage.append(image);
        await fadeElement(image, 0, 1, duration);
      } else if (previous) {
        await fadeElement(previous, 1, 0, duration);
      }
      previous?.remove();
    }

    // Cover or uncover the scene art while keeping the dialogue above it.
    async fadeBlackout(covered = true) {
      if (!this.#blackout) {
        this.#blackout = document.createElement("div");
        this.#blackout.className = "dialogue-scene-blackout";
        this.#blackout.setAttribute("aria-hidden", "true");
        this.#stage.append(this.#blackout);
      }
      const from = Number(getComputedStyle(this.#blackout).opacity);
      const to = covered ? 1 : 0;
      if (from !== to) await fadeElement(this.#blackout, from, to, sceneTransitionDuration);
    }

    setMusic(path, options) {
      return this.#music.set(path, options);
    }

    // Call during a click before awaiting a transition. Enter with the same music path.
    primeMusic(path, options) {
      this.#music.prime(path, options);
    }

    cutMusic() {
      this.#music.cut();
    }

    // Await in a line's before callback to hold dialogue until the two-second slide finishes.
    async slideCharacter(character, { action = "in", side = "left" } = {}) {
      if (!["in", "out"].includes(action) || !["left", "right"].includes(side)) {
        throw new RangeError('Expected action "in" or "out" and side "left" or "right".');
      }
      const leaving = action === "out";
      if (leaving && character.hidden) return;
      if (reducedMotion.matches) {
        character.hidden = leaving;
        return;
      }

      character.hidden = false;
      const stage = this.#stage.getBoundingClientRect();
      const bounds = character.getBoundingClientRect();
      const distance = side === "left"
        ? Math.min(0, stage.left - bounds.right) - 1
        : Math.max(0, stage.right - bounds.left) + 1;
      const offscreen = { transform: `translateX(${distance}px)`, composite: "add" };
      const resting = { transform: "translateX(0)", composite: "add" };
      const frames = leaving ? [resting, offscreen] : [offscreen, resting];
      const animation = character.animate(frames, {
        duration: characterSlideDuration, easing: "ease-in-out", fill: "both"
      });
      await waitForFade(animation);
      character.hidden = leaving;
      animation.cancel();
    }

    async shakeCharacter(character, intensity = 0.5) {
      if (reducedMotion.matches || character.hidden) return;
      const strength = Math.max(0, Math.min(1, intensity));
      if (!strength) return;
      const frames = Array.from({ length: 13 }, (_, index) => {
        const offset = index / 12;
        const direction = index % 2 ? 1 : -1;
        const distance = index === 0 ? 0 : direction * 16 * strength * (1 - offset);
        return { offset, transform: `translateX(${distance}px)`, composite: "add" };
      });
      const animation = character.animate(frames, { duration: characterShakeDuration });
      await waitForFade(animation);
      animation.cancel();
    }

    // Keep the scene visible while the background music fades and the choice sound plays.
    async goTo(destination) {
      await Promise.all([
        new Promise((resolve) => window.setTimeout(resolve, seamlessNavigationDelay)),
        this.setMusic(null)
      ]);
      window.location.assign(destination);
    }

    async exit(destination, { keepMusic = false } = {}) {
      if (this.#exiting) return;
      this.#exiting = true;
      this.#dialogue.close();
      const opacity = Number(getComputedStyle(this.#stage).opacity);
      await Promise.all([
        fadeElement(this.#stage, opacity, 0, sceneTransitionDuration),
        keepMusic ? undefined : this.setMusic(null)
      ]);
      if (destination) window.location.assign(destination);
    }
  }

  class TypingVoice {
    #media;
    #context;
    #buffer;
    #active;
    #mediaTimer;

    constructor(media, context) {
      this.#media = media;
      this.#context = context;
      if (!context) return;
      fetch(media.src)
        .then((response) => {
          if (!response.ok) throw new Error("Could not load the dialogue sound");
          return response.arrayBuffer();
        })
        .then((data) => this.#context.decodeAudioData(data))
        .then((buffer) => { this.#buffer = buffer; })
        .catch(() => {});
    }

    unlock() {
      if (this.#context?.state === "suspended") this.#context.resume().catch(() => {});
    }

    play() {
      this.#fadeBuffer();
      const context = this.#context;
      if (!this.#buffer || context.state !== "running") {
        this.#fadeMedia(true);
        return;
      }
      if (!this.#media.paused) this.#fadeMedia();

      const source = context.createBufferSource();
      const volume = context.createGain();
      const gain = volume.gain;
      const start = context.currentTime;
      const end = start + this.#buffer.duration;
      const ramp = Math.min(0.008, this.#buffer.duration / 3);
      source.buffer = this.#buffer;
      source.connect(volume);
      volume.connect(context.destination);
      gain.setValueAtTime(0, start);
      gain.linearRampToValueAtTime(1, start + ramp);
      gain.setValueAtTime(1, end - ramp);
      gain.linearRampToValueAtTime(0, end);
      this.#active = { source, gain, start, end, ramp };

      source.addEventListener("ended", () => {
        source.disconnect();
        volume.disconnect();
        if (this.#active?.source === source) this.#active = null;
      }, { once: true });
      source.start(start);
    }

    stop() {
      this.#fadeBuffer();
      this.#fadeMedia();
    }

    #fadeBuffer() {
      if (!this.#active) return;
      const { source, gain, start, end, ramp } = this.#active;
      this.#active = null;

      const now = this.#context.currentTime;
      if (now >= end) return;

      const currentGain = Math.min(1, (now - start) / ramp, (end - now) / ramp);
      const stopAt = Math.min(now + ramp, end);
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(currentGain, now);
      gain.linearRampToValueAtTime(0, stopAt);
      source.stop(stopAt);
    }

    #fadeMedia(restart = false) {
      const media = this.#media;
      window.clearInterval(this.#mediaTimer);
      const finish = () => {
        media.pause();
        media.volume = 1;
        if (restart) restartSound(media);
      };
      if (media.paused) {
        finish();
        return;
      }

      // Local files can use the media element without fetching or decoding the clip.
      const initialVolume = media.volume;
      let stepsLeft = 3;
      this.#mediaTimer = window.setInterval(() => {
        stepsLeft -= 1;
        media.volume = initialVolume * stepsLeft / 3;
        if (stepsLeft === 0) {
          window.clearInterval(this.#mediaTimer);
          this.#mediaTimer = window.setTimeout(finish, 4);
        }
      }, 4);
    }
  }

  class DialogueBox extends HTMLElement {
    #presentation;
    #panel;
    #text;
    #speaker;
    #choices;
    #advance;
    #announcement;
    #voice;
    #defaultVoice;
    #voiceContext;
    #voices = new Map();
    #hoverSound;
    #chooseSound;
    #lineSounds = new Set();
    #lines = [];
    #lineIndex = -1;
    #run = 0;
    #state = "closed";
    #concealed = false;
    #returnFocus;
    #choicePending = false;
    #glyphs = [];
    #nextCharacter = 0;
    #timer;

    constructor() {
      super();
      const shadow = this.attachShadow({ mode: "open" });
      shadow.append(template.content.cloneNode(true));
      this.#presentation = shadow.querySelector(".presentation");
      this.#panel = shadow.querySelector(".dialogue");
      this.#text = shadow.querySelector(".dialogue-text");
      this.#speaker = shadow.querySelector(".speaker");
      this.#choices = shadow.querySelector(".choices");
      this.#advance = shadow.querySelector(".advance");
      this.#announcement = shadow.querySelector("[role='status']");
      if (typeof AudioContext === "function" && location.protocol !== "file:") {
        this.#voiceContext = new AudioContext();
      }
      this.#defaultVoice = new TypingVoice(shadow.querySelector(".voice"), this.#voiceContext);
      this.#voice = this.#defaultVoice;
      this.#hoverSound = shadow.querySelector(".hover-sound");
      this.#chooseSound = shadow.querySelector(".choose-sound");
      this.#advance.addEventListener("click", this.#handleAdvance);
    }

    connectedCallback() {
      window.addEventListener("keydown", this.#handleSpace);
    }

    disconnectedCallback() {
      window.removeEventListener("keydown", this.#handleSpace);
      this.close();
    }

    // Omit speaker for narration. A line's before callback can reveal art or play a scene effect.
    // An options entry accepts one to three { text, onSelect } choices.
    async start(lines, { instant = false } = {}) {
      if (lines.some(({ options }) => options && (options.length < 1 || options.length > 3))) {
        throw new RangeError("Dialogue menus support one to three choices.");
      }

      this.close();
      const run = this.#run;
      for (const { voice } of lines) {
        if (voice && !this.#voices.has(voice)) {
          this.#voices.set(voice, new TypingVoice(new Audio(assetUrl(voice)), this.#voiceContext));
        }
      }
      this.#lines = lines;
      this.#lineIndex = -1;
      this.#state = "waiting";
      this.toggleAttribute("data-instant", instant);
      this.hidden = false;
      this.#updateControls();
      const openingFade = this.#panel.getAnimations()[0];
      await Promise.all([
        settleWithin(document.fonts.ready, 2000),
        waitForFade(openingFade)
      ]);
      if (this.#run === run) await this.#next();
    }

    close() {
      this.#run += 1;
      this.#state = "closed";
      this.#choicePending = false;
      this.#returnFocus = null;
      this.#glyphs = [];
      window.clearTimeout(this.#timer);
      this.#voice.stop();
      this.#voice = this.#defaultVoice;
      for (const sound of this.#lineSounds) sound.pause();
      this.#lineSounds.clear();
      this.#resetPanel();
      this.#setConcealed(false);
      this.hidden = true;
    }

    #resetPanel() {
      this.#panel.removeAttribute("data-ready");
      this.#text.replaceChildren();
      this.#speaker.hidden = true;
      this.#choices.hidden = true;
      this.#choices.replaceChildren();
      this.#announcement.textContent = "";
    }

    #updateControls() {
      const labels = {
        waiting: "Continue dialogue",
        typing: "Finish displaying this line",
        ready: "Continue dialogue"
      };
      this.#advance.hidden = this.#state === "choices" && !this.#concealed;
      this.#advance.setAttribute("aria-disabled", String(this.#state === "waiting" && !this.#concealed));
      this.#advance.setAttribute("aria-label", this.#concealed ? "Show dialogue" : labels[this.#state] ?? "Continue dialogue");
    }

    #setConcealed(concealed) {
      this.#concealed = concealed;
      this.#presentation.classList.toggle("is-concealed", concealed);
      this.#presentation.inert = concealed;
      this.#updateControls();
    }

    #toggle() {
      if (this.#concealed) {
        this.#setConcealed(false);
        this.#returnFocus?.focus({ preventScroll: true });
        this.#returnFocus = null;
        if (this.#state === "typing") this.#typeNext();
        return;
      }

      const focused = this.shadowRoot.activeElement;
      this.#returnFocus = this.#presentation.contains(focused) ? focused : null;
      window.clearTimeout(this.#timer);
      this.#voice.stop();
      this.#hoverSound.pause();
      this.#setConcealed(true);
      if (this.#returnFocus) this.#advance.focus({ preventScroll: true });
    }

    #handleSpace = (event) => {
      if (this.#state === "closed" || event.defaultPrevented || event.key !== " " ||
          event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.composedPath()[0];
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"))) return;

      event.preventDefault();
      if (event.repeat) return;
      this.#voice.unlock();
      this.#toggle();
    };

    #handleAdvance = (event) => {
      this.#voice.unlock();
      if (this.#concealed) {
        this.#toggle();
      } else if (this.#state === "typing") {
        this.#voice.stop();
        this.#finishLine();
      } else if (this.#state === "ready") {
        this.#next(event.detail === 0);
      }
    };

    async #next(fromKeyboard = false) {
      const line = this.#lines[++this.#lineIndex];
      if (!line) {
        this.close();
        return;
      }

      this.#resetPanel();
      this.#voice.stop();
      if (line.options) {
        this.#showChoices(line.options, fromKeyboard);
        return;
      }
      this.#voice = this.#voices.get(line.voice) ?? this.#defaultVoice;

      this.#state = "waiting";
      this.#updateControls();
      this.#speaker.textContent = line.speaker ?? "";
      this.#speaker.hidden = !line.speaker;

      if (line.before) {
        const run = this.#run;
        try {
          await line.before();
        } catch (error) {
          console.warn("Dialogue transition failed. Continuing with the next line.", error);
        }
        if (this.#run !== run) return;
      }

      this.#glyphs = Array.from(line.text, (character) => {
        const glyph = document.createElement("span");
        glyph.className = "glyph";
        glyph.textContent = character;
        return glyph;
      });
      this.#text.replaceChildren(...this.#glyphs);
      this.#nextCharacter = 0;
      this.#state = "typing";
      this.#updateControls();
      if (!this.#concealed) this.#typeNext();
    }

    #typeNext() {
      const glyphs = this.#glyphs;
      if (this.#nextCharacter === 0) this.#playLineSound(this.#lines[this.#lineIndex].sfx);
      if (this.#nextCharacter >= glyphs.length) {
        this.#finishLine();
        return;
      }

      const glyph = glyphs[this.#nextCharacter++];
      glyph.classList.add("is-visible");
      if (glyph.textContent.trim()) this.#voice.play();

      if (this.#nextCharacter < glyphs.length) {
        this.#timer = window.setTimeout(() => this.#typeNext(), typingInterval);
      } else {
        const finish = () => {
          if (this.#glyphs === glyphs && !this.#concealed && this.#state === "typing") this.#finishLine();
        };
        Promise.resolve(glyph.getAnimations()[0]?.finished).then(finish, finish);
      }
    }

    #playLineSound(path) {
      if (!path) return;
      const effect = new Audio(assetUrl(path));
      const cleanup = () => this.#lineSounds.delete(effect);
      this.#lineSounds.add(effect);
      effect.addEventListener("ended", cleanup, { once: true });
      effect.addEventListener("error", cleanup, { once: true });
      effect.play().catch(cleanup);
    }

    #finishLine() {
      window.clearTimeout(this.#timer);
      this.#state = "ready";
      this.#panel.setAttribute("data-ready", "");
      this.#updateControls();
      const { speaker, text } = this.#lines[this.#lineIndex];
      this.#announcement.textContent = speaker ? speaker + ": " + text : text;
    }

    #showChoices(options, fromKeyboard) {
      this.#state = "choices";
      this.#choices.hidden = false;
      for (const option of options) {
        const button = document.createElement("button");
        button.className = "choice";
        button.type = "button";
        button.textContent = option.text;
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("pointerenter", (event) => {
          if (event.pointerType !== "touch") restartSound(this.#hoverSound);
        });
        button.addEventListener("click", () => this.#selectOption(option, button));
        this.#choices.append(button);
      }
      this.#updateControls();
      if (fromKeyboard && !this.#concealed) this.#choices.firstElementChild.focus({ preventScroll: true });
    }

    async #selectOption(option, button) {
      if (this.#choicePending || button.getAttribute("aria-pressed") === "true") return;
      for (const choice of this.#choices.children) {
        choice.setAttribute("aria-pressed", String(choice === button));
      }
      restartSound(this.#chooseSound);
      if (!option.onSelect) return;

      const run = this.#run;
      this.#choicePending = true;
      try {
        await option.onSelect();
      } finally {
        if (run === this.#run) this.#choicePending = false;
      }
    }
  }

  customElements.define("dialogue-box", DialogueBox);
  window.DialogueScene = DialogueScene;
})();
