// ==========================================
// CHAMPI DE DEMAIN
// Authentification + Observations
// Compatible avec la base Supabase actuelle
// ==========================================

const supabase = window.supabaseClient;
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

if (!supabase) {
  console.error("Supabase client non disponible.");
}

// ------------------------------------------
// ELEMENTS HTML
// ------------------------------------------

const authStatus = document.getElementById("auth-status");
const accountLabel = document.getElementById("account-label");

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const signupButton = document.getElementById("signup");
const loginButton = document.getElementById("login");
const logoutButton = document.getElementById("logout");

const observationForm = document.getElementById("observation-form");

const speciesInput = document.getElementById("species");
const dateInput = document.getElementById("date");
const descriptionInput = document.getElementById("description");
const visibilityInput = document.getElementById("visibility");
const placeInput = document.getElementById("place");

const latitudeInput = document.getElementById("lat");
const longitudeInput = document.getElementById("lng");

const photoInput = document.getElementById("photo");
const extraPhotoInputs = [
  { input: document.getElementById("photo-under"), view: "underside" },
  { input: document.getElementById("photo-base"), view: "stem_base" }
];
const photoPreview = document.getElementById("preview");

const observationStatus = document.getElementById("obs-status");

const observationsContainer = document.getElementById("mine");
const observationsStatus = document.getElementById("mine-status");

// ------------------------------------------
// UTILITAIRES
// ------------------------------------------

function showMessage(element, message, type = "") {
  if (!element) return;

  element.textContent = message;
  element.dataset.type = type;
}

function getCurrentUser() {
  return supabase.auth.getUser();
}

function formatDate(date) {
  if (!date) return "Date inconnue";

  return new Date(date).toLocaleDateString("fr-FR");
}

// ------------------------------------------
// AUTHENTIFICATION
// ------------------------------------------

async function signup() {
  const email = emailInput?.value.trim();
  const password = passwordInput?.value;

  if (!email || !password) {
    showMessage(authStatus, "Veuillez remplir tous les champs.");
    return;
  }

  if (password.length < 6) {
    showMessage(
      authStatus,
      "Le mot de passe doit contenir au moins 6 caractères."
    );
    return;
  }

  showMessage(authStatus, "Création du compte...");

  const { data, error } = await supabase.auth.signUp({
    email,
    password
  });

  if (error) {
    showMessage(authStatus, error.message, "error");
    return;
  }

  if (data.user && !data.session) {
    showMessage(
      authStatus,
      "Compte créé ! Vérifiez votre boîte mail pour confirmer votre inscription.",
      "success"
    );

    return;
  }

  showMessage(authStatus, "Compte créé avec succès !", "success");

  await updateAuthUI();
}

// ------------------------------------------

async function login() {
  const email = emailInput?.value.trim();
  const password = passwordInput?.value;

  if (!email || !password) {
    showMessage(authStatus, "Veuillez remplir tous les champs.");
    return;
  }

  showMessage(authStatus, "Connexion en cours...");

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showMessage(authStatus, error.message, "error");
    return;
  }

  showMessage(authStatus, "Connexion réussie !", "success");

  await updateAuthUI();
}

// ------------------------------------------

async function logout() {
  const { error } = await supabase.auth.signOut();

  if (error) {
    showMessage(authStatus, error.message, "error");
    return;
  }

  showMessage(authStatus, "Vous êtes déconnecté.");

  await updateAuthUI();
}

// ------------------------------------------
// ETAT DU COMPTE
// ------------------------------------------

async function updateAuthUI() {
  const { data, error } = await getCurrentUser();

  if (error) {
    console.error(error);
    return;
  }

  const user = data.user;

  const authSection = document.getElementById("auth");
  const accountSection = document.getElementById("account");

  if (user) {
    if (authSection) authSection.hidden = true;
    if (accountSection) accountSection.hidden = false;

    if (accountLabel) {
      accountLabel.textContent = user.email;
    }

    await loadMyObservations();

  } else {
    if (authSection) authSection.hidden = false;
    if (accountSection) accountSection.hidden = true;

    if (accountLabel) {
      accountLabel.textContent = "";
    }

    if (observationsContainer) {
      observationsContainer.innerHTML = "";
    }

    showMessage(
      observationsStatus,
      "Connectez-vous pour retrouver vos observations."
    );
    showMessage(
      authStatus,
      "Connectez-vous ou créez un compte pour enregistrer vos découvertes."
    );
  }
}

// ------------------------------------------
// PHOTO
// ------------------------------------------

function previewSelectedPhotos() {
  if (!photoPreview) return;
  photoPreview.replaceChildren();
  const files = [photoInput?.files?.[0], ...extraPhotoInputs.map(x => x.input?.files?.[0])].filter(Boolean);
  for (const file of files) {
    if (!ALLOWED_PHOTO_TYPES.has(file.type) || file.size > 10 * 1024 * 1024) {
      showMessage(observationStatus, "Chaque photo doit être au format JPG, PNG ou WebP et peser moins de 10 Mo.");
      continue;
    }
    const image = document.createElement("img");
    image.src = URL.createObjectURL(file);
    image.alt = "Aperçu d’une photo du champignon";
    image.style.maxWidth = "100%";
    image.style.borderRadius = "12px";
    image.onload = () => URL.revokeObjectURL(image.src);
    photoPreview.appendChild(image);
  }
}
photoInput?.addEventListener("change", previewSelectedPhotos);
extraPhotoInputs.forEach(({input}) => input?.addEventListener("change", previewSelectedPhotos));

// ------------------------------------------
// UPLOAD PHOTO SUPABASE
// ------------------------------------------

async function uploadPhoto(file, userId) {
  if (!file) return null;
  const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" })[file.type];
  if (!extension) throw new Error("Format photo non pris en charge. Utilisez JPG, PNG ou WebP.");

  const filename = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await supabase.storage
    .from("observation-photos")
    .upload(filename, file, { cacheControl: "3600", upsert: false });
  if (error) throw error;
  return data.path;
}

async function uploadObservationPhotos(observationId, userId, primaryPhotoPath, uploadedPaths) {
  const files = [
    { file: photoInput?.files?.[0], view: "top", existingPath: primaryPhotoPath },
    ...extraPhotoInputs.map(x => ({ file: x.input?.files?.[0], view: x.view, existingPath: null }))
  ].filter(x => x.file);

  const photoRows = [];
  for (const item of files) {
    if (!ALLOWED_PHOTO_TYPES.has(item.file.type) || item.file.size > 10 * 1024 * 1024) {
      throw new Error("Chaque photo doit être au format JPG, PNG ou WebP et peser moins de 10 Mo.");
    }
    const path = item.existingPath || await uploadPhoto(item.file, userId);
    if (!item.existingPath) uploadedPaths.push(path);
    photoRows.push({ observation_id: observationId, user_id: userId, photo_path: path, view_type: item.view });
  }

  if (photoRows.length) {
    const { error } = await supabase.from("observation_photos").insert(photoRows);
    if (error) throw error;
  }
}

async function rollbackObservation(observationId, uploadedPaths, userId) {
  const cleanupErrors = [];
  if (observationId) {
    const { error } = await supabase.from("observations").delete()
      .eq("id", observationId).eq("user_id", userId);
    if (error) cleanupErrors.push("suppression de l’observation : " + error.message);
  }
  if (uploadedPaths.length) {
    const { error } = await supabase.storage.from("observation-photos").remove(uploadedPaths);
    if (error) cleanupErrors.push("suppression des photos : " + error.message);
  }
  return cleanupErrors;
}

// ------------------------------------------
// CREATION OBSERVATION
// ------------------------------------------

async function submitObservation(event) {
  event?.preventDefault();

  if (!supabase) {
    showMessage(observationStatus, "Service indisponible. Réessayez plus tard.", "error");
    return;
  }

  const { data, error: userError } = await getCurrentUser();
  if (userError || !data.user) {
    showMessage(observationStatus, "Vous devez être connecté pour enregistrer une observation.", "error");
    return;
  }

  const user = data.user;
  const selectedPhotos = [photoInput?.files?.[0], ...extraPhotoInputs.map(x => x.input?.files?.[0])].filter(Boolean);
  for (const file of selectedPhotos) {
    if (!ALLOWED_PHOTO_TYPES.has(file.type) || file.size > 10 * 1024 * 1024) {
      showMessage(observationStatus, "Chaque photo doit être au format JPG, PNG ou WebP et peser moins de 10 Mo.", "error");
      return;
    }
  }

  const observationDate = dateInput?.value || new Date().toISOString().split("T")[0];
  const description = descriptionInput?.value.trim() || null;
  const visibility = visibilityInput?.value || "private";
  const approximateLocation = placeInput?.value.trim() || null;
  const latitude = latitudeInput?.value ? Number(latitudeInput.value) : null;
  const longitude = longitudeInput?.value ? Number(longitudeInput.value) : null;

  if ((latitude !== null && !Number.isFinite(latitude)) || (longitude !== null && !Number.isFinite(longitude))) {
    showMessage(observationStatus, "Les coordonnées géographiques sont invalides.", "error");
    return;
  }

  const mushroomId = speciesInput?.value || null;
  const submitButton = observationForm?.querySelector('button[type="submit"]');
  const uploadedPaths = [];
  let savedObservationId = null;

  if (submitButton) submitButton.disabled = true;
  showMessage(observationStatus, "Enregistrement de l'observation et de ses photos…");

  try {
    let photoPath = null;
    const primaryPhoto = photoInput?.files?.[0] || null;
    if (primaryPhoto) {
      photoPath = await uploadPhoto(primaryPhoto, user.id);
      uploadedPaths.push(photoPath);
    }

    const observation = {
      user_id: user.id,
      mushroom_id: mushroomId,
      observation_date: observationDate,
      description,
      visibility,
      approximate_location: approximateLocation,
      latitude,
      longitude,
      photo_path: photoPath
    };

    const { data: savedObservation, error } = await supabase
      .from("observations")
      .insert(observation)
      .select("id")
      .single();

    if (error) throw error;
    savedObservationId = savedObservation.id;

    await uploadObservationPhotos(savedObservationId, user.id, photoPath, uploadedPaths);

    showMessage(observationStatus, "Observation et photos enregistrées avec succès !", "success");
    observationForm?.reset();
    if (photoPreview) photoPreview.replaceChildren();
    await loadMyObservations();

  } catch (error) {
    console.error("Échec de l’enregistrement de l’observation :", error);
    const cleanupErrors = await rollbackObservation(savedObservationId, uploadedPaths, user.id);
    const cleanupMessage = cleanupErrors.length
      ? " Attention : le nettoyage automatique est incomplet (" + cleanupErrors.join(" ; ") + "). Contactez l’assistance."
      : " Les fichiers temporaires ont été nettoyés ; vous pouvez réessayer.";
    showMessage(observationStatus, "Enregistrement interrompu : " + error.message + "." + cleanupMessage, "error");
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}

// ------------------------------------------
// CHARGEMENT OBSERVATIONS PERSONNELLES
// ------------------------------------------

async function loadMyObservations() {
  const { data: userData, error: userError } =
    await getCurrentUser();

  if (userError || !userData.user) {
    return;
  }

  const user = userData.user;

  showMessage(
    observationsStatus,
    "Chargement de vos observations..."
  );

  const { data, error } = await supabase
    .from("observations")
    .select(`
      id,
      observation_date,
      description,
      visibility,
      status,
      approximate_location,
      mushroom_id,
      photo_path
    `)
    .eq("user_id", user.id)
    .order("created_at", {
      ascending: false
    });

  if (error) {
    console.error(error);

    showMessage(
      observationsStatus,
      "Impossible de charger les observations."
    );

    return;
  }

  renderMyObservations(data || []);
}

// ------------------------------------------
// AFFICHAGE
// ------------------------------------------

function renderMyObservations(observations) {
  if (!observationsContainer) return;

  observationsContainer.innerHTML = "";

  if (observations.length === 0) {
    showMessage(
      observationsStatus,
      "Vous n'avez pas encore d'observation."
    );

    return;
  }

  showMessage(
    observationsStatus,
    `${observations.length} observation(s)`
  );

  observations.forEach(observation => {
    const card = document.createElement("article");

    card.className = "observation-card";

    const title = document.createElement("h3");

    title.textContent =
      observation.mushroom_id
        ? "Observation de champignon"
        : "Observation";

    const date = document.createElement("p");

    date.textContent =
      "Date : " + formatDate(observation.observation_date);

    const location = document.createElement("p");

    location.textContent =
      observation.approximate_location
        ? "Lieu : " + observation.approximate_location
        : "Lieu non renseigné";

    const description = document.createElement("p");

    description.textContent =
      observation.description || "Aucune description.";

    const status = document.createElement("p");

    status.textContent =
      "Statut : " + observation.status;

    const visibility = document.createElement("p");

    visibility.textContent =
      observation.visibility === "public"
        ? "🌍 Observation publique"
        : "🔒 Observation privée";

    card.appendChild(title);
    card.appendChild(date);
    card.appendChild(location);
    card.appendChild(description);
    card.appendChild(status);
    card.appendChild(visibility);

    observationsContainer.appendChild(card);
  });
}

// ------------------------------------------
// EVENEMENTS
// ------------------------------------------

signupButton?.addEventListener(
  "click",
  signup
);

loginButton?.addEventListener(
  "click",
  login
);

logoutButton?.addEventListener(
  "click",
  logout
);

observationForm?.addEventListener(
  "submit",
  submitObservation
);


// ------------------------------------------
// AIDE GUIDEE A L'IDENTIFICATION
// ------------------------------------------
const identificationButton = document.getElementById("build-identification");
identificationButton?.addEventListener("click", () => {
  const labels = {
    "id-shape": "Forme",
    "id-underside": "Dessous du chapeau",
    "id-ring": "Anneau",
    "id-volva": "Volve à la base",
    "id-wood": "Support",
    "id-trees": "Arbres proches",
    "id-smell": "Odeur"
  };
  const values = {};
  for (const [id,label] of Object.entries(labels)) {
    const el = document.getElementById(id);
    if (el) values[label] = el.options[el.selectedIndex]?.text || "Non renseigné";
  }
  const notes = document.getElementById("id-notes")?.value.trim();
  const report = [
    "AIDE GUIDEE — OBSERVATIONS NON DIAGNOSTIQUES",
    ...Object.entries(values).map(([k,v]) => k + " : " + v),
    notes ? "Autres observations : " + notes : ""
  ].filter(Boolean).join("\n");
  const description = document.getElementById("description");
  if (description) {
    description.value = [description.value.trim(), report].filter(Boolean).join("\n\n");
    description.scrollIntoView({behavior:"smooth",block:"center"});
  }
  const result = document.getElementById("identification-result");
  if (result) result.textContent = "Compte rendu ajouté à la description de votre observation. Aucune espèce ni comestibilité n’est confirmée : faites vérifier le spécimen par un spécialiste.";
});

// ------------------------------------------
// INITIALISATION
// ------------------------------------------

supabase?.auth.onAuthStateChange(
  async (event, session) => {
    console.log("Auth event :", event);

    await updateAuthUI();
  }
);

updateAuthUI();