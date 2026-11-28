(function () {
  "use strict";

  const sports = window.SPORTS || [];
  const countryCodes = window.COUNTRY_CODES || [];
  const citySuggestions = window.CITY_SUGGESTIONS || [];
  const categories = ["All sports", "Team sports", "Individual sports", "Indoor sports", "Outdoor sports", "Olympic sports", "Adventure sports"];
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const storageKey = "sports-academy-state-v1";
  const quotes = [
    "You don't have to be great to start, but you have to start to be great.",
    "Progress, not perfection. Show up for yourself today.",
    "Strong athletes are built one small, steady step at a time.",
    "A rest day is part of training. Recovery is progress, too.",
    "Your only competition is who you were yesterday."
  ];
  const createDefaultState = () => ({ favorites: [], completed: {}, level: "beginner", started: {}, currentDay: {}, assessments: {}, coachingGoals: {}, trainingNotes: {}, profile: null });
  let state = loadState();
  let activeCategory = "All sports";
  let activeLetter = "";
  let searchTerm = "";
  let currentSportId = "";
  let cityMatches = [];
  let activeCitySuggestion = -1;
  let editingProfile = false;
  let pendingCompletion = null;
  let toastTimer;

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
  const sportById = (id) => sports.find((sport) => sport.id === id);

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || typeof saved !== "object") return createDefaultState();
      return {
        ...createDefaultState(),
        ...saved,
        level: ["beginner", "intermediate", "advanced"].includes(saved.level) ? saved.level : "beginner",
        favorites: Array.isArray(saved.favorites) ? saved.favorites.filter((id) => sports.some((sport) => sport.id === id)) : [],
        completed: saved.completed && typeof saved.completed === "object" ? saved.completed : {},
        started: saved.started && typeof saved.started === "object" ? saved.started : {},
        currentDay: saved.currentDay && typeof saved.currentDay === "object" && !Array.isArray(saved.currentDay) ? saved.currentDay : {},
        assessments: saved.assessments && typeof saved.assessments === "object" ? saved.assessments : {},
        coachingGoals: saved.coachingGoals && typeof saved.coachingGoals === "object" && !Array.isArray(saved.coachingGoals) ? saved.coachingGoals : {},
        trainingNotes: saved.trainingNotes && typeof saved.trainingNotes === "object" && !Array.isArray(saved.trainingNotes) ? saved.trainingNotes : {},
        profile: isValidProfile(saved.profile) ? saved.profile : null
      };
    } catch (error) {
      console.warn("Could not load saved Sports Academy progress.", error);
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch (error) {
      console.warn("Could not save Sports Academy progress.", error);
      showToast("Progress couldn't be saved on this device.");
      return false;
    }
  }

  function isValidProfile(profile) {
    return Boolean(profile && typeof profile.name === "string" && typeof profile.phone === "string" &&
      Number.isInteger(profile.age) && typeof profile.place === "string");
  }

  function renderProfile() {
    const profile = state.profile;
    const gateVisible = !profile || editingProfile;
    $("#app-shell").classList.toggle("app-locked", gateVisible);
    $("#profile-gate").hidden = !gateVisible;
    if (!profile) {
      $("#profile-title").innerHTML = "Welcome to<br>your <span>training ground.</span>";
      $("#profile-gate-intro").textContent = "Create your local athlete profile to get started. Phone numbers are not verified.";
      return;
    }
    if (editingProfile) {
      $("#profile-title").innerHTML = "Update your<br><span>athlete profile.</span>";
      $("#profile-gate-intro").textContent = "Keep your details up to date.";
    }
    const firstLetter = Array.from(profile.name.trim())[0].toLocaleUpperCase();
    $("#sidebar-avatar").textContent = firstLetter;
    $("#top-profile-avatar").textContent = firstLetter;
    $("#sidebar-profile-name").textContent = profile.name;
    $("#sidebar-profile-age").textContent = `${profile.age} years · ${profile.place}`;
  }

  function openProfileEditor() {
    editingProfile = true;
    const profile = state.profile;
    $("#profile-form").reset();
    $("#phone-error").textContent = "";
    $("#profile-name").value = profile ? profile.name : "";
    $("#profile-phone").value = profile ? profile.phoneLocal || profile.phone : "";
    $("#profile-age").value = profile ? profile.age : "";
    $("#profile-place").value = profile ? profile.place : "";
    closeCitySuggestions();
    const profileCountry = profile && (
      countryCodes.find((country) => country.iso === profile.countryIso) ||
      findCountryForPhone(profile.phone)
    );
    $("#country-code").value = profileCountry ? profileCountry.iso : "IN";
    if (profile && !profile.phoneLocal && profileCountry) {
      const callingCode = profileCountry.code;
      const escapedCode = callingCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      $("#profile-phone").value = profile.phone.replace(new RegExp(`^\\s*\\+?${escapedCode}[\\s().-]*`), "");
    }
    $("#profile-clear").classList.toggle("hidden", !profile);
    $("#guardian-consent").classList.toggle("hidden", !profile || profile.age >= 13);
    if (profile && profile.age < 13) $("#guardian-confirmation").checked = true;
    renderProfile();
  }

  function setProfileStatus(message, kind) {
    const status = $("#profile-status");
    status.textContent = message || "";
    status.classList.toggle("is-error", kind === "error");
    status.classList.toggle("is-success", kind === "success");
  }

  function getInternationalPhone() {
    const country = countryCodes.find((item) => item.iso === $("#country-code").value);
    const localPhone = $("#profile-phone").value.trim();
    const localDigits = localPhone.replace(/\D/g, "");
    if (!country || !/^[()\d.\-\s]+$/.test(localPhone)) {
      throw new Error("Enter a valid phone number and country code.");
    }
    const nationalDigits = country.iso !== "IT" && localDigits.startsWith("0") ? localDigits.slice(1) : localDigits;
    const digits = `${country.code}${nationalDigits}`;
    if (nationalDigits.length < 4 || digits.length < 7 || digits.length > 15) {
      throw new Error("Enter a valid phone number (7–15 digits including the calling code).");
    }
    return `+${digits}`;
  }

  function findCountryForPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    const matches = countryCodes.filter((country) => digits.startsWith(country.code))
      .sort((a, b) => b.code.length - a.code.length);
    return matches.find((country) => country.iso === "US") || matches[0] || null;
  }

  function renderCountryOptions() {
    const popularIsoCodes = ["IN", "US", "GB", "CA", "AU", "AE", "NZ", "SG", "PK", "BD", "ZA", "IE", "DE", "FR", "JP"];
    const popular = popularIsoCodes.map((iso) => countryCodes.find((country) => country.iso === iso)).filter(Boolean);
    const popularSet = new Set(popularIsoCodes);
    const remaining = countryCodes.filter((country) => !popularSet.has(country.iso));
    const option = (country) => `<option value="${escapeHtml(country.iso)}">${escapeHtml(country.name)} (+${escapeHtml(country.code)})</option>`;
    $("#country-code").innerHTML = `<optgroup label="Common countries">${popular.map(option).join("")}</optgroup><optgroup label="All countries">${remaining.map(option).join("")}</optgroup>`;
    $("#country-code").value = "IN";
  }

  function normalizeCity(value) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  }

  function closeCitySuggestions() {
    const list = $("#city-suggestions");
    list.classList.add("hidden");
    list.innerHTML = "";
    cityMatches = [];
    activeCitySuggestion = -1;
    $("#profile-place").setAttribute("aria-expanded", "false");
    $("#profile-place").removeAttribute("aria-activedescendant");
  }

  function renderCitySuggestions(query) {
    const value = normalizeCity(query.trim());
    const list = $("#city-suggestions");
    if (!value) {
      closeCitySuggestions();
      return;
    }

    cityMatches = citySuggestions
      .filter((city) => normalizeCity(city).includes(value))
      .slice(0, 8);
    activeCitySuggestion = -1;
    if (cityMatches.length) {
      list.innerHTML = cityMatches.map((city, index) =>
        `<button class="city-suggestion" type="button" role="option" id="city-option-${index}" data-city-suggestion="${index}" aria-selected="false">${escapeHtml(city)}</button>`
      ).join("");
    } else {
      list.innerHTML = `<p class="city-suggestion-empty" role="status">No matching city. You can still enter any city.</p>`;
    }
    list.classList.remove("hidden");
    $("#profile-place").setAttribute("aria-expanded", "true");
  }

  function selectCitySuggestion(index) {
    const selectedCity = cityMatches[index];
    if (!selectedCity) return;
    $("#profile-place").value = selectedCity;
    closeCitySuggestions();
    $("#profile-place").focus();
  }

  function setActiveCitySuggestion(index) {
    activeCitySuggestion = (index + cityMatches.length) % cityMatches.length;
    $$(".city-suggestion[role='option']", $("#city-suggestions")).forEach((option, optionIndex) => {
      const active = optionIndex === activeCitySuggestion;
      option.setAttribute("aria-selected", String(active));
      if (active) {
        $("#profile-place").setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function showToast(message) {
    const region = $("#toast-region");
    if (!region) return;
    region.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { region.innerHTML = ""; }, 2800);
  }

  function updateDateLabels() {
    const now = new Date();
    const dateOptions = { weekday: "long", month: "long", day: "numeric" };
    $("#today-label").textContent = now.toLocaleDateString(undefined, dateOptions).toUpperCase();
    $("#dashboard-date").textContent = now.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function renderCategoryPills() {
    $("#category-pills").innerHTML = categories.map((category) =>
      `<button class="category-pill ${category === activeCategory ? "selected" : ""}" data-filter-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`
    ).join("");
  }

  function renderAlphabet() {
    const letters = new Set(sports.map((sport) => sport.name[0].toUpperCase()));
    $("#alphabet-bar").innerHTML = `<button class="letter-button ${activeLetter ? "" : "selected"}" data-letter="">ALL</button>` +
      alphabet.map((letter) => `<button class="letter-button ${activeLetter === letter ? "selected" : ""}" data-letter="${letter}" ${letters.has(letter) ? "" : "disabled"}>${letter}</button>`).join("");
  }

  function filteredSports() {
    return sports.filter((sport) => {
      const matchesCategory = activeCategory === "All sports" || sport.category.includes(activeCategory);
      const matchesLetter = !activeLetter || sport.name.toUpperCase().startsWith(activeLetter);
      const haystack = `${sport.name} ${sport.tagline} ${sport.category.join(" ")} ${(sport.disciplines || []).join(" ")} ${(sport.searchTerms || []).join(" ")}`.toLowerCase();
      return matchesCategory && matchesLetter && haystack.includes(searchTerm.toLowerCase());
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  function renderSports() {
    const list = filteredSports();
    $("#result-count").textContent = `${list.length} ${list.length === 1 ? "SPORT" : "SPORTS"} TO EXPLORE`;
    $("#sport-grid").innerHTML = list.map((sport, index) => `
      <article class="sport-card" style="--card-delay:${Math.min(index, 9) * 35}ms">
        <button class="sport-card-main" data-open-sport="${escapeHtml(sport.id)}" aria-label="Explore ${escapeHtml(sport.name)}">
          <div class="sport-card-image">
            <img src="${escapeHtml(sport.image)}" alt="${escapeHtml(sport.name)}" loading="lazy">
            <span class="sport-card-icon ${escapeHtml(sport.color)}">${escapeHtml(sport.icon)}</span>
            <span class="sport-card-categories">${escapeHtml(sport.category[0])}</span>
          </div>
          <div class="sport-card-copy"><div><h3>${escapeHtml(sport.name)}</h3><p>${escapeHtml(sport.tagline)}</p></div><span class="card-arrow">↗</span></div>
        </button>
        <button class="favorite-toggle ${state.favorites.includes(sport.id) ? "is-favorite" : ""}" data-favorite="${escapeHtml(sport.id)}" aria-label="${state.favorites.includes(sport.id) ? "Remove" : "Add"} ${escapeHtml(sport.name)} ${state.favorites.includes(sport.id) ? "from" : "to"} favourites">${state.favorites.includes(sport.id) ? "★" : "☆"}</button>
      </article>`).join("");
    $("#empty-state").classList.toggle("hidden", list.length > 0);
    $("#sport-grid").classList.toggle("hidden", list.length === 0);
  }

  function setView(view) {
    $$(".view").forEach((section) => section.classList.remove("active-view"));
    const target = $(`#${view}-view`);
    if (target) target.classList.add("active-view");
    $("#breadcrumb-current").textContent = view === "sport" ? (sportById(currentSportId)?.name || "SPORT").toUpperCase() : view === "dashboard" ? "MY DASHBOARD" : "DISCOVER";
    $$(".nav-link[data-nav]").forEach((button) => button.classList.toggle("active", button.dataset.nav === view || (view === "sport" && button.dataset.nav === "home")));
    window.scrollTo({ top: 0, behavior: "smooth" });
    $("#sidebar").classList.remove("sidebar-open");
  }

  function openSport(id) {
    const sport = sportById(id);
    if (!sport) return;
    currentSportId = id;
    renderSportDetail(sport);
    setView("sport");
    history.replaceState({ view: "sport", id }, "", `#sport/${encodeURIComponent(id)}`);
  }

  function youtubeSearchUrl(query) {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  }

  function sessionEffort(level, age) {
    const effort = {
      beginner: "Easy effort (about 3–4/10): move slowly and stay comfortable.",
      intermediate: "Moderate effort (about 5–6/10): add a small challenge while keeping clean form.",
      advanced: "Challenging but controlled (about 6–7/10): progress precision or decision-making, never train to exhaustion."
    }[level] || "Easy effort: move slowly and stay comfortable.";
    if (age >= 2 && age <= 6) {
      return "Ages 2–6: keep coaching easy and playful (about 2–3/10), use short 5–10 minute bouts, and stop when the child is tired or loses interest. An adult must supervise.";
    }
    if (age >= 7 && age <= 12) {
      return "Ages 7–12: use challenging skill progressions at moderate effort (about 4–6/10), supervised by a parent/guardian or coach. Challenge accuracy and coordination, not maximum strength, speed, or impact.";
    }
    if (age >= 13 && age <= 17) {
      return "Ages 13–17: use challenging, technique-first coaching at about 5–6/10 effort. No maximum lifts or forced repetitions; high-risk and contact skills need qualified supervision.";
    }
    if (age >= 18 && age <= 30) {
      return "Ages 18–30: use hard but controlled coaching (about 6–7/10). Progress skill or resistance gradually and never train to exhaustion.";
    }
    if (age > 30) {
      return "Ages 31+: use easy coaching (about 3–4/10), simple controlled variations, and extra rest. Stop for pain, dizziness, or unusual breathlessness.";
    }
    return effort;
  }

  function ageTrainingProfile(age) {
    if (age >= 2 && age <= 6) {
      return {
        label: "AGES 2–6 · EASY",
        note: "Keep coaching easy and playful, with an adult supervising throughout. Use short activity bouts and stop if the child is tired or loses interest. The scheduled block includes demonstrations and rests; it is not a requirement to keep exercising.",
        exerciseCue: "Keep this playful and very easy; use a short 5–10 minute bout, then rest."
      };
    }
    if (age >= 7 && age <= 12) {
      return {
        label: "AGES 7–12 · CHALLENGE",
        note: "Harder coaching means more challenging skills, not exhausting exercise. Use adult or coach supervision, bodyweight or light equipment, and no maximum-effort tests, heavy lifting, or unsupervised contact.",
        exerciseCue: "Try a more accurate or coordinated version, not a faster or harder-impact one; stop before form slips."
      };
    }
    if (age >= 13 && age <= 17) {
      return {
        label: "AGES 13–17 · CHALLENGE",
        note: "Use challenging, technique-first practice with age-appropriate coaching. Avoid maximum lifting and forced repetitions; contact and high-risk skills require qualified supervision.",
        exerciseCue: "Use controlled practice and rest between sets; stop before technique breaks down."
      };
    }
    if (age >= 18 && age <= 30) {
      return {
        label: "AGES 18–30 · HARD",
        note: "Hard coaching means challenging but controlled practice, not training to exhaustion. Increase difficulty gradually, keep sound technique, and take breaks.",
        exerciseCue: "Use a challenging variation only while you can maintain controlled form."
      };
    }
    if (age > 30) {
      return {
        label: "AGES 31+ · EASY",
        note: "Use easy variations and extra recovery regardless of selected level. If you are new to exercise or have health concerns, check with a healthcare professional before starting.",
        exerciseCue: "Choose a simple, low-impact variation and stop if you feel pain, dizziness, or unusual breathlessness."
      };
    }
    return null;
  }

  function localDateInputValue(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function tournamentCountdown(dateValue) {
    if (!dateValue) return "Add a tournament date to see how much preparation time remains.";
    const tournamentDate = new Date(`${dateValue}T00:00:00`);
    if (Number.isNaN(tournamentDate.getTime())) return "Enter a valid tournament date.";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysUntil = Math.round((tournamentDate.getTime() - today.getTime()) / 86400000);
    if (daysUntil < 0) return "That date has passed. Update it to calculate your preparation time.";
    if (daysUntil === 0) return "The tournament is today.";
    return `Tournament in ${daysUntil} day${daysUntil === 1 ? "" : "s"} (about ${Math.ceil(daysUntil / 7)} week${daysUntil === 1 ? "" : "s"}).`;
  }

  function tournamentAgeComparison(age, minimumValue, maximumValue) {
    const hasMinimum = minimumValue !== "";
    const hasMaximum = maximumValue !== "";
    const minimumAge = hasMinimum ? Number(minimumValue) : null;
    const maximumAge = hasMaximum ? Number(maximumValue) : null;
    if (!hasMinimum && !hasMaximum) {
      return `Athlete profile age: ${age}. Enter the tournament's official age limits to compare eligibility.`;
    }
    if ((hasMinimum && !Number.isInteger(minimumAge)) || (hasMaximum && !Number.isInteger(maximumAge)) ||
      (hasMinimum && (minimumAge < 0 || minimumAge > 120)) || (hasMaximum && (maximumAge < 0 || maximumAge > 120))) {
      return "Enter whole-number age limits between 0 and 120.";
    }
    if (hasMinimum && hasMaximum && minimumAge > maximumAge) {
      return "The minimum age cannot be greater than the maximum age.";
    }
    if (hasMinimum && age < minimumAge) {
      return `Age ${age} is below this category's minimum age of ${minimumAge}.`;
    }
    if (hasMaximum && age > maximumAge) {
      return `Age ${age} is above this category's maximum age of ${maximumAge}.`;
    }
    if (hasMinimum && hasMaximum) {
      return `Age ${age} is within the entered ${minimumAge}–${maximumAge} age range. Confirm the event's official age cut-off rules.`;
    }
    if (hasMinimum) return `Age ${age} meets the minimum age of ${minimumAge}; add a maximum age if the category has one.`;
    return `Age ${age} is within the maximum age of ${maximumAge}; add a minimum age if the category has one.`;
  }

  function updateCoachingPreview(form) {
    const age = Number(state.profile && state.profile.age) || 0;
    const minimumAge = $("[name='categoryMinAge']", form).value;
    const maximumAge = $("[name='categoryMaxAge']", form).value;
    $("[data-age-comparison]", form).textContent = tournamentAgeComparison(age, minimumAge, maximumAge);
    $("[data-tournament-countdown]", form).textContent = tournamentCountdown($("[name='tournamentDate']", form).value);
  }

  function renderCoachingIntake(sport) {
    const saved = state.coachingGoals[sport.id] && typeof state.coachingGoals[sport.id] === "object"
      ? state.coachingGoals[sport.id]
      : {};
    const age = Number(state.profile && state.profile.age) || 0;
    const ageProfile = ageTrainingProfile(age);
    const minimumDate = localDateInputValue(new Date());
    const minimumAge = saved.categoryMinAge == null ? "" : saved.categoryMinAge;
    const maximumAge = saved.categoryMaxAge == null ? "" : saved.categoryMaxAge;
    return `
      <section class="coaching-intake" aria-labelledby="coaching-intake-title">
        <div class="coaching-intake-heading">
          <div><p class="eyebrow"><span class="eyebrow-line"></span> YOUR COACHING GOALS</p><h2 id="coaching-intake-title">${saved.reason ? "Your plan, your reason." : "Before coaching begins."}</h2><p>Share what motivates you and any event you are preparing for. These details are saved on this device for ${escapeHtml(sport.name)}.</p></div>
          ${ageProfile ? `<span class="coaching-age-badge">${escapeHtml(ageProfile.label)}</span>` : ""}
        </div>
        <form class="coaching-intake-form" data-coaching-intake="${escapeHtml(sport.id)}">
          <label for="coaching-reason">Why did you choose ${escapeHtml(sport.name)}?</label>
          <textarea id="coaching-reason" name="reason" maxlength="400" placeholder="What do you enjoy or hope to learn?" required>${escapeHtml(saved.reason || "")}</textarea>
          <div class="coaching-intake-grid">
            <label for="coaching-tournament">What tournament or event are you preparing for?<input id="coaching-tournament" name="tournament" type="text" maxlength="120" value="${escapeHtml(saved.tournament || "")}" placeholder="Optional — enter an event or tournament name"></label>
            <label for="coaching-date">Tournament date<input id="coaching-date" name="tournamentDate" type="date" min="${minimumDate}" value="${escapeHtml(saved.tournamentDate || "")}"></label>
            <label for="coaching-category">Tournament category<input id="coaching-category" name="category" type="text" maxlength="80" value="${escapeHtml(saved.category || "")}" placeholder="For example: U12, junior, open"></label>
          </div>
          <p class="coaching-countdown" data-tournament-countdown role="status">${escapeHtml(tournamentCountdown(saved.tournamentDate || ""))}</p>
          <fieldset class="coaching-age-range">
            <legend>Official category age limits</legend>
            <div class="coaching-intake-grid">
              <label for="coaching-min-age">Minimum age<input id="coaching-min-age" name="categoryMinAge" type="number" min="0" max="120" step="1" value="${escapeHtml(minimumAge)}" placeholder="Optional"></label>
              <label for="coaching-max-age">Maximum age<input id="coaching-max-age" name="categoryMaxAge" type="number" min="0" max="120" step="1" value="${escapeHtml(maximumAge)}" placeholder="Optional"></label>
            </div>
            <p class="coaching-age-help">Age divisions vary by sport and organizer. Enter the official limits from the event rules; eligibility may depend on age on a specified cut-off date.</p>
            <p class="coaching-age-result" data-age-comparison role="status">${escapeHtml(tournamentAgeComparison(age, String(minimumAge), String(maximumAge)))}</p>
          </fieldset>
          <button class="button button-lime" type="submit">${saved.reason ? "UPDATE COACHING GOALS" : "SAVE COACHING GOALS"} <span>↗</span></button>
        </form>
      </section>`;
  }

  function saveCoachingIntake(form) {
    const sportId = form.dataset.coachingIntake;
    const sport = sportById(sportId);
    if (!sport || !form.reportValidity()) return;
    const reason = $("[name='reason']", form).value.trim();
    const minimumValue = $("[name='categoryMinAge']", form).value;
    const maximumValue = $("[name='categoryMaxAge']", form).value;
    const minimumAge = minimumValue === "" ? null : Number(minimumValue);
    const maximumAge = maximumValue === "" ? null : Number(maximumValue);
    const comparison = $("[data-age-comparison]", form);
    if (!reason) {
      comparison.textContent = "Please tell us why you chose this sport before saving your coaching goals.";
      $("[name='reason']", form).focus();
      return;
    }
    if ((minimumAge !== null && !Number.isInteger(minimumAge)) || (maximumAge !== null && !Number.isInteger(maximumAge)) ||
      (minimumAge !== null && (minimumAge < 0 || minimumAge > 120)) || (maximumAge !== null && (maximumAge < 0 || maximumAge > 120)) ||
      (minimumAge !== null && maximumAge !== null && minimumAge > maximumAge)) {
      comparison.textContent = "Enter valid whole-number age limits and make sure the minimum is not greater than the maximum.";
      return;
    }
    state.coachingGoals[sportId] = {
      reason,
      tournament: $("[name='tournament']", form).value.trim(),
      tournamentDate: $("[name='tournamentDate']", form).value,
      category: $("[name='category']", form).value.trim(),
      categoryMinAge: minimumAge,
      categoryMaxAge: maximumAge
    };
    const selectedDay = Number($(".day-button.selected") && $(".day-button.selected").dataset.planDay) || 0;
    saveState();
    renderSportDetail(sport, selectedDay);
    showToast(`Coaching goals saved for ${sport.name}.`);
  }

  function trainingBlock(title, minutes, instructions, videoUrl, videoLabel) {
    return { title, minutes, instructions, videoUrl: videoUrl || "", videoLabel: videoLabel || "WATCH SPORT LESSON ↗" };
  }

  function breakBlock(title, minutes, instructions) {
    return { ...trainingBlock(title, minutes, instructions), isBreak: true };
  }

  function sessionTiming(blocks) {
    return blocks.reduce((timing, block) => {
      timing[block.isBreak ? "breaks" : "coaching"] += block.minutes;
      return timing;
    }, { coaching: 0, breaks: 0 });
  }

  function exerciseBlock(sport, title, minutes, instructions, videoFocus) {
    const query = `${sport.name} ${videoFocus || title} real-life example demonstration`;
    return trainingBlock(title, minutes, instructions, youtubeSearchUrl(query), "WATCH THIS EXERCISE EXAMPLE ↗");
  }

  function personalizeExerciseBlocks(blocks, ageProfile) {
    if (!ageProfile) return blocks;
    return blocks.map((block) => block.videoLabel === "WATCH THIS EXERCISE EXAMPLE ↗"
      ? { ...block, instructions: `${block.instructions} ${ageProfile.exerciseCue}` }
      : block);
  }

  function getTrainingDay(sport, day, level) {
    const week = Math.min(4, Math.ceil(day / 7));
    const dayInWeek = ((day - 1) % 7) + 1;
    const age = Number(state.profile && state.profile.age) || 0;
    const ageProfile = ageTrainingProfile(age);
    const effort = sessionEffort(level, age);
    const isRestDay = dayInWeek === 7;
    const isLightDay = dayInWeek === 6;
    const isAssessment = day === 30;
    const warmup = sport.warmup[(day - 1) % sport.warmup.length];
    const useFoundationalOptions = age >= 2 && (age <= 12 || age > 30);
    const drills = useFoundationalOptions ? sport.drills.slice(0, Math.min(4, sport.drills.length)) : sport.drills;
    const workouts = useFoundationalOptions ? sport.workouts.slice(0, Math.min(3, sport.workouts.length)) : sport.workouts;
    const techniques = useFoundationalOptions ? sport.techniques.slice(0, Math.min(3, sport.techniques.length)) : sport.techniques;
    const technique = techniques[(day * 2 + week) % techniques.length];
    const lessonUrl = youtubeSearchUrl(`${sport.name} beginner coaching ${sport.video}`);
    const phase = [
      { title: "Learn the movement", goal: "Build a comfortable starting point and practise the basics with control." },
      { title: "Build consistency", goal: "Repeat sound technique and grow confidence without rushing the pace." },
      { title: "Connect your skills", goal: "Join two familiar skills smoothly and stay balanced under light pressure." },
      { title: "Practise and review", goal: "Use the skills in a simple challenge and notice what feels more consistent." }
    ][week - 1];
    const planTitle = `${["Foundation", "Consistency", "Coordination", "Practice"][week - 1]}: ${technique}`;

    if (isRestDay) {
      const recoveryDurations = {
        beginner: [12, 15, 20, 15, 12, 8, 8],
        intermediate: [12, 18, 20, 15, 12, 10, 8],
        advanced: [12, 20, 18, 18, 14, 10, 8]
      }[level] || [12, 15, 20, 15, 12, 8, 8];
      const recoverySkill = drills[(day + week) % drills.length];
      const optionalMobility = sport.warmup[(day + 1) % sport.warmup.length];
      const blocks = [
        exerciseBlock(sport, `Gentle mobility: ${warmup}`, recoveryDurations[0], `Use this easy movement as recovery. Keep every movement comfortable; no conditioning or hard repetitions.`, warmup),
        trainingBlock("Watch a coaching lesson", recoveryDurations[1], `Watch the lesson, then write down one safe technique cue to remember: ${sport.video}`, lessonUrl),
        breakBlock("Full rest and hydration break", recoveryDurations[2], "Sit or lie down comfortably, drink to thirst, and let your body recover. This is not exercise time."),
        trainingBlock(`Recovery technique review: ${recoverySkill}`, recoveryDurations[3], `Talk through or visualise ${recoverySkill} and ${technique}. Do not add speed, resistance, impact, or contact.`),
        exerciseBlock(sport, `Optional recovery movement: ${optionalMobility}`, recoveryDurations[4], "Only if you feel well, use this as a gentle mobility cue or take an easy walk. Skip it if tired or sore.", optionalMobility),
        trainingBlock("Progress journal", recoveryDurations[5], "Write one thing that felt good this week and one question for a coach."),
        exerciseBlock(sport, "Calm cooldown", recoveryDurations[6], "Finish with quiet breathing and a comfortable stretch. Stop if anything hurts.")
      ];
      const timing = sessionTiming(blocks);
      return {
        rest: true,
        light: true,
        title: "Recovery & coaching review",
        instructions: `Keep today restorative: ${timing.coaching} minutes of gentle coaching and learning, separate from ${timing.breaks} minutes of full rest. Day 7 is intentionally excluded from the 90–100 minute training-day coaching target.`,
        duration: `${timing.coaching}m coaching · ${timing.breaks}m rest`,
        ageLabel: ageProfile && ageProfile.label,
        ageNote: ageProfile && ageProfile.note,
        skills: "Recovery, reflection, and safe technique",
        goal: "Recover fully and return feeling ready; no physical-performance target today.",
        recovery: "Prioritise rest, regular meals, hydration, and sleep. Skip optional movement if tired, sore, or unwell.",
        blocks: personalizeExerciseBlocks(blocks, ageProfile)
      };
    }

    const index = day - 1;
    const firstDrill = drills[index % drills.length];
    let secondDrillIndex = (Math.floor(index / drills.length) + index + 1) % drills.length;
    if (drills[secondDrillIndex] === firstDrill) secondDrillIndex = (secondDrillIndex + 1) % drills.length;
    const secondDrill = drills[secondDrillIndex];
    const workout = workouts[(index * 3 + week) % workouts.length];
    const application = techniques[(index * 5 + Math.floor(index / 3)) % techniques.length];

    if (isAssessment) {
      const assessmentSkill = drills[0];
      const followUpSkill = drills[1] || techniques[0];
      const assessmentDurations = {
        beginner: [8, 14, 15, 12, 12, 10, 11, 10, 8],
        intermediate: [10, 12, 17, 14, 14, 12, 12, 8, 8],
        advanced: [12, 10, 19, 17, 16, 12, 12, 8, 6]
      }[level] || [8, 14, 15, 12, 12, 10, 11, 10, 8];
      const blocks = [
        exerciseBlock(sport, "Easy warm-up", assessmentDurations[0], `Move gently using: ${warmup} Keep it relaxed; this is not a fitness test.`, warmup),
        trainingBlock("Review your first lesson", assessmentDurations[1], `Revisit the safe technique cues from: ${sport.video}`, lessonUrl),
        exerciseBlock(sport, `Repeat your baseline skill: ${assessmentSkill}`, assessmentDurations[2], `Practise ${assessmentSkill} in the same comfortable setting as your first check-in. Compare control, not speed.`, assessmentSkill),
        exerciseBlock(sport, `Second skill check: ${followUpSkill}`, assessmentDurations[3], `Try ${followUpSkill} with a coach or partner if available. Stop before fatigue changes your form.`, followUpSkill),
        exerciseBlock(sport, `Gentle sport movement: ${workout}`, assessmentDurations[4], `Use ${workout} at an easy pace. No maximum-effort tests or extra repetitions.`, workout),
        breakBlock("Hydration and rest", assessmentDurations[5], "Take a seated break, drink to thirst, and note how your energy feels."),
        exerciseBlock(sport, `Confidence practice: ${application}`, assessmentDurations[6], `Choose one familiar technique—${application}—and practise it comfortably.`, application),
        exerciseBlock(sport, "Cooldown", assessmentDurations[7], "Walk slowly, breathe normally, and use only comfortable mobility."),
        trainingBlock("Compare and set a next goal", assessmentDurations[8], "Use the skill and energy sliders above, compare with your saved baseline, then save the check-in. Progress differs for everyone; record what changed without expecting a particular result.")
      ];
      const timing = sessionTiming(blocks);
      return {
        rest: false,
        light: true,
        title: "Day 30 progress check",
        instructions: `Review your starting check-in under similar, safe conditions. This is not a maximum-effort test. It includes ${timing.coaching} minutes of coaching, excluding ${timing.breaks} minutes for hydration and rest.`,
        duration: `${timing.coaching}m coaching · ${timing.breaks}m break`,
        ageLabel: ageProfile && ageProfile.label,
        ageNote: ageProfile && ageProfile.note,
        skills: `${assessmentSkill}, confidence, and self-awareness`,
        goal: "Notice any change in comfort or consistency, then choose one realistic next goal.",
        recovery: "Keep the assessment easy, take breaks, and stop if you feel pain, dizziness, or unusual fatigue.",
        blocks: personalizeExerciseBlocks(blocks, ageProfile)
      };
    }

    const durations = {
      beginner: [8, 18, 14, 14, 12, 9, 10, 7, 7],
      intermediate: [10, 11, 18, 17, 15, 7, 13, 7, 4],
      advanced: [12, 8, 20, 20, 16, 8, 10, 7, 7]
    }[level] || [8, 18, 14, 14, 12, 9, 10, 7, 7];
    const dayEffort = isLightDay ? "Light technique day: keep effort very easy (about 2–3/10), practise smoothly, and stop while fresh." : effort;
    const ageBasedCoaching = Boolean(ageProfile);
    const blocks = [
      exerciseBlock(sport, "Warm-up", durations[0], `Follow this sport-specific warm-up: ${warmup} Begin gently and use a safe, clear practice space.`, warmup),
      trainingBlock("Coach demonstration & video lesson", durations[1], `Watch first, then identify one technique cue for today's focus: ${sport.video}`, lessonUrl),
      exerciseBlock(sport, firstDrill, durations[2], `Practise ${firstDrill} in short, controlled bouts. ${dayEffort} Pause whenever your form or focus drops.`),
      exerciseBlock(sport, secondDrill, durations[3], `Now work on ${secondDrill}. ${dayEffort} Add only one small variation (accuracy, balance, or decision-making) if the first version feels comfortable.`),
      exerciseBlock(sport, workout, durations[4], `Use this sport-supporting activity: ${workout}. ${dayEffort} Choose a safe variation and take breaks; never push through pain.`),
      breakBlock("Water and recovery break", durations[5], "Pause, hydrate, and check how your body feels. This break is excluded from coaching minutes."),
      exerciseBlock(sport, `Apply the skill: ${application}`, durations[6], `Combine today's work with ${application} in a simple, non-contact challenge. ${dayEffort}`, application),
      exerciseBlock(sport, "Cool-down", durations[7], "Walk or move gently, breathe normally, and use comfortable mobility. Do not force stretches."),
      trainingBlock(day === 1 ? "Record your day-one baseline" : "Coach notes & next step", durations[8], day === 1
        ? "Use the skill and energy sliders above and save your starting ratings. Note one familiar movement to compare again on Day 30."
        : "Record one skill that felt easier and one cue to remember tomorrow. Finish with a positive, realistic goal.")
    ];
    const timing = sessionTiming(blocks);
    return {
      rest: false,
      light: isLightDay,
      title: isLightDay ? `Light skill tune-up: ${firstDrill}` : planTitle,
      instructions: `${phase.goal} ${ageBasedCoaching ? "Follow the age-based coaching guidance above; the selected level does not override its effort and safety limits." : "The selected level changes the challenge, not the need for rest."} This session provides ${timing.coaching} minutes of coaching plus ${timing.breaks} minutes for water and recovery; coaching includes demonstrations, practice, and cooldown, not nonstop exercise.`,
      duration: `${timing.coaching}m coaching · ${timing.breaks}m break`,
      ageLabel: ageProfile && ageProfile.label,
      ageNote: ageProfile && ageProfile.note,
      skills: `${firstDrill}, ${secondDrill}, and ${application}`,
      goal: isLightDay ? "Refresh familiar movements and finish feeling comfortable, not tired." : phase.goal,
      recovery: "Take water breaks as needed, avoid training through pain, and get adequate sleep. Day 6 is light; Day 7 is recovery.",
      blocks: personalizeExerciseBlocks(blocks, ageProfile)
    };
  }

  function getPlanStart(id) {
    const savedDay = Number(state.currentDay[id]);
    if (Number.isInteger(savedDay) && savedDay >= 1 && savedDay <= 30) return savedDay;
    if (!state.started[id]) {
      state.started[id] = new Date().toISOString().slice(0, 10);
      saveState();
    }
    const start = new Date(`${state.started[id]}T12:00:00`);
    const now = new Date();
    const elapsed = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000);
    return Math.max(1, Math.min(30, elapsed + 1));
  }

  function isCompleted(id, day) {
    return Boolean(state.completed[id] && state.completed[id][day]);
  }

  function renderPlan(sport, selectedDay) {
    const currentDay = selectedDay || getPlanStart(sport.id);
    const currentWeek = Math.min(4, Math.ceil(currentDay / 7));
    const days = Array.from({ length: 30 }, (_, index) => index + 1);
    const dayInfo = getTrainingDay(sport, currentDay, state.level);
    const completed = isCompleted(sport.id, currentDay);
    const notes = state.trainingNotes[sport.id];
    const learningNote = notes && typeof notes[currentDay] === "string" ? notes[currentDay] : "";
    const showCompletionPrompt = Boolean(pendingCompletion && pendingCompletion.sportId === sport.id && pendingCompletion.day === currentDay);
    const completionLabel = completed ? (learningNote ? "✓ SECTION COMPLETED" : "ADD LEARNING NOTE") : "MARK SECTION COMPLETE";
    const completionButtonClass = completed && learningNote ? "button-complete" : dayInfo.rest ? "button-dark" : "button-lime";
    return `
      <section class="plan-section" id="training-plan">
        <div class="plan-heading"><div><p class="eyebrow"><span class="eyebrow-line"></span> YOUR PERSONAL 30-DAY PLAN</p><h2>One month. <span>Notice what changes.</span></h2><p>Training and assessment days provide 90–100 minutes of coaching, excluding water and rest breaks. Day 7 remains a recovery day; coaching is not nonstop exercise. Progress varies.</p></div>
          <label class="level-select-label">YOUR LEVEL<select id="level-select"><option value="beginner" ${state.level === "beginner" ? "selected" : ""}>Beginner</option><option value="intermediate" ${state.level === "intermediate" ? "selected" : ""}>Intermediate</option><option value="advanced" ${state.level === "advanced" ? "selected" : ""}>Advanced</option></select></label>
        </div>
        <div class="week-tabs">${[1, 2, 3, 4].map((week) => `<button class="week-tab ${week === currentWeek ? "selected" : ""}" data-plan-week="${week}"><small>WEEK 0${week}</small><strong>${["Find your feet", "Build your skills", "Make it click", "Play & reflect"][week - 1]}</strong><span>${week === 1 ? "Days 1–7" : week === 2 ? "Days 8–14" : week === 3 ? "Days 15–21" : "Days 22–30"}</span></button>`).join("")}</div>
        <div class="plan-layout">
          <div class="day-picker" aria-label="Choose a training day">${days.map((day) => `<button class="day-button ${day === currentDay ? "selected" : ""} ${isCompleted(sport.id, day) ? "completed" : ""} ${getTrainingDay(sport, day, state.level).rest ? "rest-day" : ""}" data-plan-day="${day}" aria-label="Day ${day}${isCompleted(sport.id, day) ? ", completed" : ""}"><span>${String(day).padStart(2, "0")}</span>${isCompleted(sport.id, day) ? "<i>✓</i>" : ""}</button>`).join("")}</div>
          <article class="day-card">
            <div class="day-card-top"><div><span class="day-kicker">WEEK ${String(currentWeek).padStart(2, "0")} · DAY ${String(currentDay).padStart(2, "0")}</span><h3>${escapeHtml(dayInfo.title)}</h3></div><span class="day-duration">${dayInfo.rest ? "◌" : "◷"} ${escapeHtml(dayInfo.duration)}</span></div>
            <p class="day-instructions">${escapeHtml(dayInfo.instructions)}</p>
            ${dayInfo.ageNote ? `<p class="age-training-note"><strong>${escapeHtml(dayInfo.ageLabel)} PLAN</strong> ${escapeHtml(dayInfo.ageNote)}</p>` : ""}
            <div class="day-meta-grid"><div><span>SKILLS TO PRACTISE</span><strong>${escapeHtml(dayInfo.skills)}</strong></div><div><span>TODAY'S GOAL</span><strong>${escapeHtml(dayInfo.goal)}</strong></div></div>
            <section class="session-breakdown" aria-label="Today's coaching and exercises">
              <div class="session-breakdown-heading"><h4>Today's coaching &amp; exercises</h4><span>${dayInfo.blocks.length} guided blocks</span></div>
              <ol>${dayInfo.blocks.map((block, index) => `
                <li class="session-block">
                  <div class="session-block-top"><span>BLOCK ${String(index + 1).padStart(2, "0")}</span><span>${block.minutes} MIN</span></div>
                  <h5>${escapeHtml(block.title)}</h5>
                  <p>${escapeHtml(block.instructions)}</p>
                  ${block.videoUrl ? `<a class="exercise-video-link" href="${escapeHtml(block.videoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(block.videoLabel)}</a>` : ""}
                </li>`).join("")}</ol>
            </section>
            <div class="recovery-note"><span>↺</span><p><strong>Rest & recovery</strong><br>${escapeHtml(dayInfo.recovery)}</p></div>
            ${completed && learningNote ? `<div class="learning-note"><strong>WHAT I LEARNED</strong><p>${escapeHtml(learningNote)}</p></div>` : ""}
            ${showCompletionPrompt ? `
              <form class="completion-note-form" data-completion-note data-sport-id="${escapeHtml(sport.id)}" data-day="${currentDay}">
                <label for="completion-note">What did you learn from today's coaching section?</label>
                <textarea id="completion-note" name="note" maxlength="500" placeholder="Write a skill, technique cue, or something you noticed..." required>${escapeHtml(learningNote)}</textarea>
                <small class="completion-note-help">Add a short reflection before logging this day.</small>
                <div class="completion-note-actions"><button class="button button-lime" type="submit">SAVE NOTE &amp; COMPLETE</button><button class="text-button" type="button" data-cancel-completion="${escapeHtml(sport.id)}" data-day="${currentDay}">CANCEL</button></div>
              </form>` : ""}
            ${!showCompletionPrompt ? `<button class="button ${completionButtonClass} mark-complete" data-complete-day="${currentDay}">${completionLabel}${!dayInfo.rest && (!completed || !learningNote) ? " <span>↗</span>" : ""}</button>` : ""}
          </article>
        </div>
      </section>`;
  }

  function renderVideoLibrary(sport) {
    const videos = [
      { title: "Fundamentals & technique", query: `${sport.name} beginner coaching fundamentals ${sport.video}` },
      { title: "Warm-up & movement prep", query: `${sport.name} beginner safe warm up mobility` },
      { title: "Skill drills", query: `${sport.name} beginner drills ${sport.drills[0]}` }
    ];
    return `
      <section class="video-library">
        <div class="video-library-heading"><div class="video-icon" aria-hidden="true">▶</div><div><span>LEARN BY WATCHING</span><h3>${escapeHtml(sport.name)} coaching videos</h3><p>Browse demonstrations before practising; choose a qualified, beginner-appropriate coach.</p></div></div>
        <div class="video-link-grid">${videos.map((video) => `<a class="video-library-link" href="${escapeHtml(youtubeSearchUrl(video.query))}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(video.title)}</span><strong>WATCH ↗</strong></a>`).join("")}</div>
        <small>Video links open YouTube search results, not a pre-selected video. Preview results and follow your coach's safety instructions.</small>
      </section>`;
  }

  function renderSportDetail(sport, selectedDay) {
    const assessment = state.assessments[sport.id] || {};
    const currentAssessment = assessmentScores(assessment.latest || assessment.baseline);
    $("#sport-detail").innerHTML = `
      <div class="sport-hero">
        <img src="${escapeHtml(sport.image)}" alt="${escapeHtml(sport.name)}">
        <div class="sport-hero-overlay"></div>
        <div class="sport-hero-content"><button class="back-link" data-nav="home">← ALL SPORTS</button><div class="sport-hero-tags">${sport.category.map((category) => `<span>${escapeHtml(category)}</span>`).join("")}${sport.olympicSeason ? `<span>${escapeHtml(sport.olympicSeason)} Olympics</span>` : ""}</div><h1>${escapeHtml(sport.name)}<span>.</span></h1><p>${escapeHtml(sport.tagline)}</p></div>
        <button class="hero-favorite ${state.favorites.includes(sport.id) ? "is-favorite" : ""}" data-favorite="${escapeHtml(sport.id)}">${state.favorites.includes(sport.id) ? "★ SAVED TO MY SPORTS" : "☆ SAVE SPORT"}</button>
      </div>
      <div class="sport-detail-content">
        <div class="detail-main">
          <div class="detail-intro"><p class="eyebrow"><span class="eyebrow-line"></span> GET TO KNOW THE GAME</p><h2>A good place to <span>begin.</span></h2><p>${escapeHtml(sport.intro)}</p></div>
          <div class="detail-grid">
            ${detailCard("THE RULES OF PLAY", "01", sport.rules, "rule-card")}
            ${detailCard("GEAR UP", "02", sport.equipment, "equipment-card")}
            ${detailCard("TECHNIQUE TOOLKIT", "03", sport.techniques, "technique-card")}
            ${detailCard("SKILLS TO GROW", "04", sport.skills, "skills-card")}
            ${detailCard("WHAT IT TAKES", "05", sport.qualities, "qualities-card")}
            ${detailCard("TRAINING BASICS", "06", sport.workouts, "workout-card")}
            ${detailCard("WARM-UP & COOLDOWN", "07", sport.warmup, "warmup-card")}
            ${detailCard("PLAY IT SAFE", "08", sport.safety, "safety-card")}
            ${sport.disciplines && sport.disciplines.length ? detailCard(sport.olympicSeason === "Winter" ? "WINTER OLYMPIC DISCIPLINES" : "OLYMPIC DISCIPLINES", "09", sport.disciplines, "discipline-card") : ""}
          </div>
          <section class="assessment-card">
            <div class="assessment-copy"><p class="eyebrow"><span class="eyebrow-line"></span> FITNESS &amp; SKILL CHECK-IN</p><h2>Your <span>starting line.</span></h2><p>Take a quick, no-pressure check-in. There are no grades here — just a snapshot of how you feel today. Revisit it as you train and notice what changes.</p><small>Use a 1–5 scale: 1 = just starting · 5 = feeling confident</small></div>
            <div class="assessment-controls">
              <label class="rating-control"><span><strong>SPORT SKILL CONFIDENCE</strong><output id="skill-rating-output">${currentAssessment.skill}/5</output></span><input id="skill-rating" type="range" min="1" max="5" step="1" value="${currentAssessment.skill}" aria-label="Sport skill confidence from 1 to 5"></label>
              <label class="rating-control"><span><strong>FITNESS &amp; ENERGY TODAY</strong><output id="fitness-rating-output">${currentAssessment.fitness}/5</output></span><input id="fitness-rating" type="range" min="1" max="5" step="1" value="${currentAssessment.fitness}" aria-label="Fitness and energy today from 1 to 5"></label>
              <button class="button button-dark" data-save-assessment="${escapeHtml(sport.id)}">${assessment.baseline ? "SAVE CHECK-IN" : "SAVE YOUR BASELINE"} <span>↗</span></button>
              ${assessment.baseline ? `<small class="assessment-last-saved">Last check-in: ${escapeHtml(new Date(assessment.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</small>` : ""}
            </div>
          </section>
          ${renderVideoLibrary(sport)}
        </div>
      </div>
      ${renderCoachingIntake(sport)}
      ${renderPlan(sport, selectedDay)}`;
    $("#breadcrumb-current").textContent = sport.name.toUpperCase();
  }

  function detailCard(title, number, items, className) {
    const isParagraphs = className === "skills-card";
    return `<article class="detail-card ${className}"><div class="detail-card-heading"><span>${number}</span><h3>${title}</h3></div><ul>${items.map((item) => `<li>${isParagraphs ? `<p>${escapeHtml(item)}</p>` : escapeHtml(item)}</li>`).join("")}</ul></article>`;
  }

  function toggleFavorite(id) {
    if (state.favorites.includes(id)) {
      state.favorites = state.favorites.filter((favorite) => favorite !== id);
      showToast(`${sportById(id).name} removed from your lineup.`);
    } else {
      state.favorites.push(id);
      showToast(`${sportById(id).name} added to your lineup.`);
    }
    saveState();
    renderSports();
    if (currentSportId === id && $("#sport-view").classList.contains("active-view")) renderSportDetail(sportById(id));
    if ($("#dashboard-view").classList.contains("active-view")) renderDashboard();
  }

  function completeDay(id, day, note) {
    if (!state.completed[id]) state.completed[id] = {};
    const wasCompleted = isCompleted(id, day);
    const learningNote = String(note || "").trim();
    const removingCompletion = wasCompleted && !learningNote;
    if (removingCompletion) {
      delete state.completed[id][day];
    } else {
      if (!learningNote) return;
      if (!wasCompleted) state.completed[id][day] = new Date().toISOString();
      if (!state.trainingNotes[id] || typeof state.trainingNotes[id] !== "object" || Array.isArray(state.trainingNotes[id])) {
        state.trainingNotes[id] = {};
      }
      state.trainingNotes[id][day] = learningNote;
    }
    pendingCompletion = null;
    const selectedDay = removingCompletion ? Number(day) : Math.min(30, Number(day) + 1);
    if (!state.currentDay || typeof state.currentDay !== "object" || Array.isArray(state.currentDay)) state.currentDay = {};
    state.currentDay[id] = selectedDay;
    const saved = saveState();
    const sport = sportById(id);
    renderSportDetail(sport, selectedDay);
    if ($("#dashboard-view").classList.contains("active-view")) renderDashboard();
    if (saved) {
      if (removingCompletion) showToast("Section unmarked. You can log it again anytime.");
      else if (Number(day) < 30) showToast(`Learning note saved. Day ${selectedDay} is ready.`);
      else showToast("Learning note saved. Your 30-day plan is complete.");
    }
  }

  function totalCompleted(id) {
    return Object.keys(state.completed[id] || {}).filter((day) => state.completed[id][day]).length;
  }

  function assessmentScores(scores) {
    const rating = (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 5 ? Number(value) : 3;
    return { skill: rating(scores && scores.skill), fitness: rating(scores && scores.fitness) };
  }

  function renderDashboard() {
    const favoriteSports = state.favorites.map(sportById).filter(Boolean);
    const total = favoriteSports.reduce((sum, sport) => sum + totalCompleted(sport.id), 0);
    const activePlans = favoriteSports.filter((sport) => state.started[sport.id]).length;
    const streak = total > 0 ? Math.min(total, 7) : 0;
    $("#dashboard-summary").innerHTML = `
      <article class="summary-card"><span class="summary-icon summary-lime">✳</span><div><span>SESSIONS COMPLETED</span><strong>${total}</strong><small>Every session counts</small></div></article>
      <article class="summary-card"><span class="summary-icon summary-blue">◷</span><div><span>ACTIVE TRAINING PLANS</span><strong>${activePlans}</strong><small>Keep building your rhythm</small></div></article>
      <article class="summary-card"><span class="summary-icon summary-orange">↗</span><div><span>PERSONAL BEST</span><strong>${streak} <small>days</small></strong><small>${streak ? "A lovely run of effort" : "Your first session is waiting"}</small></div></article>`;

    $("#favorite-count").textContent = `${favoriteSports.length} ${favoriteSports.length === 1 ? "sport" : "sports"}`;
    $("#favorite-list").innerHTML = favoriteSports.length ? favoriteSports.map((sport) => `
      <article class="favorite-item"><img src="${escapeHtml(sport.image)}" alt="" loading="lazy"><div><h3>${escapeHtml(sport.name)}</h3><p>${totalCompleted(sport.id)} sessions · ${escapeHtml(state.level)} level</p></div><button class="small-open-button" data-open-sport="${escapeHtml(sport.id)}">OPEN ↗</button><button class="remove-favorite" data-favorite="${escapeHtml(sport.id)}" aria-label="Remove ${escapeHtml(sport.name)}">×</button></article>`).join("") : `<div class="panel-empty"><span>✳</span><p>Your lineup is ready for its first sport.</p><button class="text-link" data-nav="home">EXPLORE SPORTS ↗</button></div>`;

    const todaySport = favoriteSports.find((sport) => state.started[sport.id]) || favoriteSports[0];
    $("#dashboard-today").innerHTML = todaySport ? dashboardTodayCard(todaySport) : `<div class="panel-empty"><span>◷</span><p>Save a sport and your daily training will show up here.</p><button class="text-link" data-nav="home">FIND A SPORT ↗</button></div>`;

    const progressMax = 30;
    $("#progress-content").innerHTML = favoriteSports.length ? favoriteSports.map((sport) => {
      const completed = totalCompleted(sport.id);
      const percent = Math.min(100, Math.round(completed / progressMax * 100));
      const started = Boolean(state.started[sport.id]);
      const assessment = state.assessments[sport.id];
      let assessmentText = "Add your first fitness & skill check-in.";
      if (assessment && assessment.baseline && assessment.latest) {
        const baseline = assessmentScores(assessment.baseline);
        const latest = assessmentScores(assessment.latest);
        const skillChange = latest.skill - baseline.skill;
        const fitnessChange = latest.fitness - baseline.fitness;
        assessmentText = `Skill ${formatChange(skillChange)} · Fitness ${formatChange(fitnessChange)} since baseline`;
      }
      return `<button class="progress-row" data-open-sport="${escapeHtml(sport.id)}"><div class="progress-row-top"><strong>${escapeHtml(sport.name)}</strong><span>${completed}/30 sessions</span></div><div class="progress-track"><i style="width:${percent}%"></i></div><small>${started ? `${percent}% through your 30-day journey` : "Open your sport to start a plan"}</small><small class="assessment-progress">${escapeHtml(assessmentText)}</small></button>`;
    }).join("") : `<div class="panel-empty compact"><p>Your skill progress will appear once you pick a sport.</p><button class="text-link" data-nav="home">GET STARTED ↗</button></div>`;

    const weekWins = favoriteSports.reduce((sum, sport) => sum + Object.keys(state.completed[sport.id] || {}).filter((day) => state.completed[sport.id][day] && Date.now() - new Date(state.completed[sport.id][day]).getTime() < 7 * 86400000).length, 0);
    const achievements = [
      { icon: "✳", title: "First steps", detail: total ? "You logged your first session." : "Log your first training session.", earned: total > 0 },
      { icon: "↗", title: "Showing up", detail: weekWins ? `${weekWins} sessions this week. Keep that energy.` : "Complete a session this week to unlock.", earned: weekWins > 0 },
      { icon: "★", title: "Curious athlete", detail: favoriteSports.length >= 2 ? "You've added more than one sport." : "Save two sports to explore different skills.", earned: favoriteSports.length >= 2 }
    ];
    $("#achievement-content").innerHTML = achievements.map((achievement) => `<div class="achievement-row ${achievement.earned ? "earned" : ""}"><span class="achievement-icon">${achievement.earned ? achievement.icon : "○"}</span><div><strong>${escapeHtml(achievement.title)}</strong><p>${escapeHtml(achievement.detail)}</p></div><span class="achievement-status">${achievement.earned ? "EARNED" : "IN PROGRESS"}</span></div>`).join("");
    $("#motivation-quote").textContent = `“${quotes[new Date().getDate() % quotes.length]}”`;
  }

  function formatChange(change) {
    if (change > 0) return `+${change}`;
    if (change < 0) return String(change);
    return "steady";
  }

  function dashboardTodayCard(sport) {
    const day = getPlanStart(sport.id);
    const plan = getTrainingDay(sport, day, state.level);
    return `<div class="today-sport"><img src="${escapeHtml(sport.image)}" alt="" loading="lazy"><div><span>${plan.rest ? "RECOVERY DAY" : `DAY ${String(day).padStart(2, "0")} · ${escapeHtml(sport.name.toUpperCase())}`}</span><strong>${escapeHtml(plan.title)}</strong><small>${escapeHtml(plan.duration)} · ${escapeHtml(plan.skills)}</small></div></div><p class="today-goal">${escapeHtml(plan.goal)}</p><button class="button ${isCompleted(sport.id, day) ? "button-complete" : "button-dark"} dashboard-today-action" data-dashboard-action="${escapeHtml(sport.id)}" data-action-day="${day}">${isCompleted(sport.id, day) ? "✓ SESSION LOGGED" : "VIEW TODAY'S SESSION"} <span>↗</span></button>`;
  }

  function scrollToSports() {
    setView("home");
    setTimeout(() => $("#sport-search-section").scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function handleClick(event) {
    const target = event.target.closest("button, a");
    if (!target) return;
    if (target.dataset.citySuggestion !== undefined) {
      selectCitySuggestion(Number(target.dataset.citySuggestion));
      return;
    }
    if (target.matches("[data-nav]")) {
      event.preventDefault();
      const view = target.dataset.nav;
      if (view === "home") {
        setView("home");
        history.replaceState({ view: "home" }, "", "#");
      } else if (view === "dashboard") {
        renderDashboard();
        setView("dashboard");
        history.replaceState({ view: "dashboard" }, "", "#dashboard");
      }
      return;
    }
    if (target.id === "all-sports-link" || target.id === "start-exploring" || target.id === "cta-discover" || target.id === "dashboard-find-sport") {
      scrollToSports();
      return;
    }
    if (target.id === "menu-toggle") {
      $("#sidebar").classList.toggle("sidebar-open");
      return;
    }
    if (target.id === "edit-profile" || target.id === "top-profile-avatar") {
      openProfileEditor();
      return;
    }
    if (target.dataset.category) {
      activeCategory = target.dataset.category;
      activeLetter = "";
      searchTerm = "";
      $("#sport-search").value = "";
      renderCategoryPills();
      renderAlphabet();
      renderSports();
      setView("home");
      return;
    }
    if (target.dataset.filterCategory) {
      activeCategory = target.dataset.filterCategory;
      activeLetter = "";
      renderCategoryPills();
      renderAlphabet();
      renderSports();
      return;
    }
    if (target.dataset.letter !== undefined) {
      activeLetter = target.dataset.letter;
      renderAlphabet();
      renderSports();
      return;
    }
    if (target.id === "sort-button") {
      activeLetter = "";
      renderAlphabet();
      renderSports();
      return;
    }
    if (target.id === "clear-filters") {
      activeCategory = "All sports";
      activeLetter = "";
      searchTerm = "";
      $("#sport-search").value = "";
      renderCategoryPills();
      renderAlphabet();
      renderSports();
      return;
    }
    if (target.dataset.openSport) {
      openSport(target.dataset.openSport);
      return;
    }
    if (target.dataset.favorite) {
      toggleFavorite(target.dataset.favorite);
      return;
    }
    if (target.dataset.planDay) {
      renderSportDetail(sportById(currentSportId), Number(target.dataset.planDay));
      $("#training-plan").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (target.dataset.planWeek) {
      const week = Number(target.dataset.planWeek);
      const day = Math.min((week - 1) * 7 + 1, 30);
      renderSportDetail(sportById(currentSportId), day);
      $("#training-plan").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (target.dataset.cancelCompletion !== undefined) {
      pendingCompletion = null;
      renderSportDetail(sportById(target.dataset.cancelCompletion), Number(target.dataset.day));
      return;
    }
    if (target.dataset.completeDay) {
      const day = Number(target.dataset.completeDay);
      const savedNote = state.trainingNotes[currentSportId] && state.trainingNotes[currentSportId][day];
      if (isCompleted(currentSportId, day) && typeof savedNote === "string" && savedNote.trim()) {
        completeDay(currentSportId, day);
      } else {
        pendingCompletion = { sportId: currentSportId, day };
        renderSportDetail(sportById(currentSportId), day);
        const noteField = $("#completion-note");
        if (noteField) {
          noteField.focus();
          noteField.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      return;
    }
    if (target.dataset.saveAssessment) {
      const id = target.dataset.saveAssessment;
      const assessment = state.assessments[id] || {};
      const values = { skill: Number($("#skill-rating").value), fitness: Number($("#fitness-rating").value) };
      const isFirstCheckIn = !assessment.baseline;
      if (isFirstCheckIn) assessment.baseline = values;
      assessment.latest = values;
      assessment.updatedAt = new Date().toISOString();
      state.assessments[id] = assessment;
      saveState();
      renderSportDetail(sportById(id));
      showToast(isFirstCheckIn ? "Your baseline is saved. Check in again to see what changes." : "Check-in saved. Nice work noticing your progress.");
      return;
    }
    if (target.dataset.dashboardAction) {
      openSport(target.dataset.dashboardAction);
      setTimeout(() => {
        const dayButton = $(`[data-plan-day="${target.dataset.actionDay}"]`);
        if (dayButton) dayButton.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
      return;
    }
  }

  function onSearch(event) {
    searchTerm = event.target.value.trim();
    activeLetter = "";
    renderAlphabet();
    renderSports();
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.matches("form[data-completion-note]")) {
      event.preventDefault();
      const sportId = form.dataset.sportId;
      const day = Number(form.dataset.day);
      const noteField = $("[name='note']", form);
      if (!sportById(sportId) || !Number.isInteger(day) || day < 1 || day > 30 || !form.reportValidity()) return;
      const note = noteField.value.trim();
      if (!note) {
        noteField.setCustomValidity("Please add a short note about what you learned today.");
        noteField.reportValidity();
        return;
      }
      noteField.setCustomValidity("");
      completeDay(sportId, day, note);
      return;
    }
    if (form.matches("form[data-coaching-intake]")) {
      event.preventDefault();
      saveCoachingIntake(form);
    }
  });
  $("#sport-search").addEventListener("input", onSearch);
  $("#sport-search").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.target.value = "";
      searchTerm = "";
      renderSports();
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "skill-rating") $("#skill-rating-output").textContent = `${event.target.value}/5`;
    if (event.target.id === "fitness-rating") $("#fitness-rating-output").textContent = `${event.target.value}/5`;
    if (event.target.id === "profile-place") renderCitySuggestions(event.target.value);
    if (event.target.id === "profile-age") {
      const needsGuardian = Number(event.target.value) > 0 && Number(event.target.value) < 13;
      $("#guardian-consent").classList.toggle("hidden", !needsGuardian);
      if (!needsGuardian) $("#guardian-confirmation").checked = false;
    }
    if (event.target.id === "completion-note") event.target.setCustomValidity("");
    const coachingForm = event.target.closest("form[data-coaching-intake]");
    if (coachingForm) updateCoachingPreview(coachingForm);
  });
  $("#profile-place").addEventListener("keydown", (event) => {
    if (!cityMatches.length) {
      if (event.key === "Escape") closeCitySuggestions();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveCitySuggestion(activeCitySuggestion + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveCitySuggestion(activeCitySuggestion < 0 ? cityMatches.length - 1 : activeCitySuggestion - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectCitySuggestion(activeCitySuggestion < 0 ? 0 : activeCitySuggestion);
    } else if (event.key === "Escape") {
      closeCitySuggestions();
    }
  });
  document.addEventListener("click", (event) => {
    if (!$("#profile-place").parentElement.contains(event.target)) closeCitySuggestions();
  });
  $("#profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;

    const name = $("#profile-name").value.trim();
    const phoneLocal = $("#profile-phone").value.trim();
    const selectedCountry = countryCodes.find((country) => country.iso === $("#country-code").value);
    const age = Number($("#profile-age").value);
    const place = $("#profile-place").value.trim();
    const previousProfile = state.profile;
    let phone;

    try {
      phone = getInternationalPhone();
    } catch (error) {
      $("#phone-error").textContent = error.message;
      return;
    }

    if (name.length < 2 || !Number.isInteger(age) || age < 2 || age > 120 || place.length < 2) {
      setProfileStatus("Please check your name, age, and city or town.", "error");
      return;
    }
    if (age < 13 && !$("#guardian-confirmation").checked) {
      $("#guardian-confirmation").setCustomValidity("A parent or guardian needs to set up this profile.");
      $("#guardian-confirmation").reportValidity();
      return;
    }
    $("#guardian-confirmation").setCustomValidity("");

    const callingCode = selectedCountry ? `+${selectedCountry.code}` : "";
    state.profile = {
      name,
      phone,
      phoneLocal,
      countryIso: selectedCountry ? selectedCountry.iso : "",
      countryCode: callingCode,
      age,
      place
    };
    $("#phone-error").textContent = "";
    editingProfile = false;
    saveState();
    renderProfile();
    if ($("#sport-view").classList.contains("active-view")) {
      const selectedDay = Number($(".day-button.selected") && $(".day-button.selected").dataset.planDay) || getPlanStart(currentSportId);
      renderSportDetail(sportById(currentSportId), selectedDay);
    } else if ($("#dashboard-view").classList.contains("active-view")) {
      renderDashboard();
    }
    setProfileStatus("");
    showToast(previousProfile ? "Your athlete profile has been updated." : "Welcome to Sports Academy.");
  });
  $("#guardian-confirmation").addEventListener("change", (event) => {
    event.currentTarget.setCustomValidity("");
  });
  $("#profile-clear").addEventListener("click", () => {
    const confirmed = window.confirm("Clear this device's profile and permanently clear its saved training progress?");
    if (!confirmed) return;
    state = createDefaultState();
    editingProfile = false;
    saveState();
    renderProfile();
    openProfileEditor();
    showToast("This device's profile and saved progress have been cleared.");
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "level-select") {
      const selectedDay = Number($(".day-button.selected") && $(".day-button.selected").dataset.planDay) || getPlanStart(currentSportId);
      state.level = event.target.value;
      saveState();
      renderSportDetail(sportById(currentSportId), selectedDay);
      showToast(`Your ${state.level} plan is ready.`);
    }
  });
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#sport-search").focus();
      scrollToSports();
    }
  });
  window.addEventListener("popstate", () => {
    if (location.hash.startsWith("#sport/")) {
      const id = decodeURIComponent(location.hash.slice(7));
      if (sportById(id)) openSport(id);
    } else if (location.hash === "#dashboard") {
      renderDashboard();
      setView("dashboard");
    } else {
      setView("home");
    }
  });

  renderCategoryPills();
  renderAlphabet();
  renderCountryOptions();
  closeCitySuggestions();
  renderSports();
  renderDashboard();
  updateDateLabels();
  if (state.profile) renderProfile();
  else openProfileEditor();
  if (location.hash.startsWith("#sport/")) {
    const id = decodeURIComponent(location.hash.slice(7));
    if (sportById(id)) openSport(id);
  } else if (location.hash === "#dashboard") {
    setView("dashboard");
  }
}());
