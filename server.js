// --- 1. Importations ---
const express = require('express');
const https = require('https');
const selfsigned = require('selfsigned');
const cors = require('cors'); // NOUVEAU : Pour autoriser votre portfolio

const app = express();
const port = process.env.PORT || 8888; // Render fournit son propre port

// --- 2. Configuration & Variables d'Environnement ---
// Ces variables doivent être définies dans Render (Settings > Environment)
// et dans un fichier .env pour le local.
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI;
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://www.baptiste-boin.fr'; // Pour CORS

// Vérification de sécurité au démarrage
if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
  console.error("ERREUR CRITIQUE : Il manque des variables d'environnement (CLIENT_ID, etc.)");
  process.exit(1);
}

// Configuration CORS (Autorise votre portfolio à contacter l'API)
app.use(cors({
  origin: FRONTEND_URL 
}));

// Stockage temporaire (Note : En production réelle, utiliser une base de données est mieux)
let access_token = '';


// --- 3. Fonctions Helper (API Spotify) ---

/**
 * Fonction universelle pour appeler Spotify.
 * Gère les endpoints courts ("v1/me") ou les URLs complètes (pour la pagination).
 */
async function fetchWebApi(endpoint, method = "GET", body = null) {
  // Si endpoint commence par http, c'est une URL complète, sinon on ajoute le prefixe
  const url = endpoint.startsWith('http') ? endpoint : `https://api.spotify.com/${endpoint}`;
  
  const res = await fetch(url, {
    method,
    headers: {
      "Authorization": `Bearer ${access_token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : null,
  });

  if (!res.ok) {
    // Gestion spécifique si le token est expiré (401)
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(`Spotify Error ${res.status}: ${JSON.stringify(errorBody)}`);
  }

  // 204 No Content (ex: PUT réussi)
  if (res.status === 204) return {};
  return await res.json();
}

async function getTopTracks() {
  const data = await fetchWebApi("v1/me/top/tracks?time_range=short_term&limit=15", "GET");
  return data.items;
}

async function findPlaylistByName(name) {
  let url = "v1/me/playlists?limit=50"; // Première page
  while (url) {
    const data = await fetchWebApi(url, "GET");
    const found = data.items.find(p => p.name === name);
    if (found) return found;
    // Spotify renvoie l'URL complète de la page suivante dans 'next'
    url = data.next; 
  }
  return null;
}

async function createPlaylist(name, tracksUri) {
  const user = await fetchWebApi("v1/me", "GET");
  
  const playlist = await fetchWebApi(`v1/users/${user.id}/playlists`, "POST", {
      name: name,
      description: "Top 15 auto-généré par mon API",
      public: false
    }
  );

  await fetchWebApi(`v1/playlists/${playlist.id}/tracks`, "POST", { uris: tracksUri });
  return playlist;
}

async function replaceTracks(playlistId, uris) {
  return fetchWebApi(`v1/playlists/${playlistId}/tracks`, "PUT", { uris: uris });
}


// --- 4. Routes ---

// A. Route de Login : Redirige vers Spotify
app.get('/login', (req, res) => {
  const scope = [
    "user-top-read",
    "playlist-read-private",
    "playlist-modify-public",
    "playlist-modify-private"
  ].join(" ");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    scope: scope,
    redirect_uri: REDIRECT_URI,
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
});


// B. Route Callback : Échange le code contre le token
app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.send("Erreur : Pas de code reçu de Spotify.");

  try {
    const authOptions = {
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        code: code,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code'
      })
    };

    const response = await fetch('https://accounts.spotify.com/api/token', authOptions);
    const data = await response.json();

    if (!response.ok) {
      return res.send(`Erreur Auth: ${data.error_description}`);
    }

    access_token = data.access_token;
    // refresh_token = data.refresh_token; // À stocker si vous voulez une connexion permanente

    // Redirection vers le script final
    res.redirect('/run-script');

  } catch (err) {
    console.error(err);
    res.send("Erreur serveur lors de l'authentification.");
  }
});


// C. Route Principale : Exécute la logique
app.get('/run-script', async (req, res) => {
  if (!access_token) return res.redirect('/login');

  const TARGET_NAME = "Top 15 - Dernières 4 semaines";

  try {
    const tracks = await getTopTracks();
    const uris = tracks.map(t => t.uri);
    
    // Recherche playlist existante
    const existing = await findPlaylistByName(TARGET_NAME);

    let resultUrl = "";
    
    if (existing) {
      console.log("Mise à jour de la playlist...");
      await replaceTracks(existing.id, uris);
      resultUrl = existing.external_urls.spotify;
      res.send(`Playlist mise à jour ! <a href="${resultUrl}" target="_blank">Ouvrir Spotify</a>`);
    } else {
      console.log("Création de la playlist...");
      const newP = await createPlaylist(TARGET_NAME, uris);
      resultUrl = newP.external_urls.spotify;
      res.send(`Playlist créée ! <a href="${resultUrl}" target="_blank">Ouvrir Spotify</a>`);
    }

  } catch (err) {
    console.error("Erreur script:", err.message);
    res.status(500).send(`Erreur : ${err.message}`);
  }
});


// --- 5. Lancement du Serveur (Hybride) ---

// Si on est en PRODUCTION (Render définit NODE_ENV=production)
if (process.env.NODE_ENV === 'production') {
  app.listen(port, () => {
    console.log(`✅ PROD : Serveur lancé sur le port ${port}`);
    console.log(`API URL : ${REDIRECT_URI.replace('/callback', '')}`);
  });
} 
// Si on est en LOCAL (Développement)
else {
  console.log("⚠️ DEV : Génération certificat auto-signé pour HTTPS Local...");
  const pems = selfsigned.generate([{ name: "commonName", value: "localhost" }], { days: 365 });
  
  https.createServer({ key: pems.private, cert: pems.cert }, app).listen(port, () => {
    console.log(`✅ DEV : Serveur HTTPS lancé sur https://localhost:${port}`);
  });
}