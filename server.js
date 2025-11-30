// --- 1. Importations et Configuration ---
const express = require('express');
const https = require('https');
const selfsigned = require('selfsigned');

const app = express();
const port = 8888;

// === VOS IDENTIFIANTS ===
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;

// MUST USE HTTPS FROM SPOTIFY RULES 2025
const REDIRECT_URI = process.env.REDIRECT_URI;

// Stockage temporaire (dev)
let access_token = '';
let refresh_token = '';


// --- 2. ROUTE : /login ---
app.get('/login', (req, res) => {
  const scope = [
    "user-top-read",
    "playlist-read-private",
    "playlist-modify-public",
    "playlist-modify-private"
  ].join(" ");

  const authUrl =
    "https://accounts.spotify.com/authorize?" +
    new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      scope: scope,
      redirect_uri: REDIRECT_URI,
    }).toString();

  console.log("Redirection vers Spotify:", authUrl);
  res.redirect(authUrl);
});


// --- 3. ROUTE : /callback ---
app.get('/callback', async (req, res) => {
  const code = req.query.code;

  if (!code) {
    return res.send("Erreur : code non reçu.");
  }

  console.log("Code reçu, échange contre un token...");

  const authHeader =
    "Basic " + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");

  try {
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Authorization": authHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code,
        redirect_uri: REDIRECT_URI,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Erreur échange token:", data);
      return res.send(`Erreur: ${data.error_description}`);
    }

    access_token = data.access_token;
    refresh_token = data.refresh_token;

    console.log("Token OK !");
    res.redirect('/run-script');

  } catch (err) {
    console.error("Erreur fetch callback:", err);
    res.send("Erreur interne du serveur.");
  }
});


// --- 4. Fonction générique pour l'API Spotify ---
async function fetchWebApi(endpoint, method = "GET", body = null) {
  const url = `https://api.spotify.com/${endpoint}`;
  
  const res = await fetch(url, {
    method,
    headers: {
      "Authorization": `Bearer ${access_token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : null,
  });

  if (!res.ok) {
    throw new Error(`Spotify API Error: ${res.status} ${res.statusText}`);
  }

  if (res.status === 204) return {};
  return await res.json();
}


// --- 5. Logique : Top tracks + playlist ---
// Récupère les 15 top titres
async function getTopTracks() {
  const data = await fetchWebApi(
    "v1/me/top/tracks?time_range=short_term&limit=15",
    "GET"
  );
  return data.items;
}

// Trouve une playlist par nom
async function findPlaylistByName(name) {
  let url = "v1/me/playlists?limit=50";
  while (url) {
    const data = await fetchWebApi(url, "GET");
    const found = data.items.find(p => p.name === name);
    if (found) return found;
    url = data.next ? data.next.replace("https://api.spotify.com/", "") : null;
  }
  return null;
}

// Remplace tous les titres dans une playlist
async function replaceTracks(playlistId, uris) {
  return fetchWebApi(`v1/playlists/${playlistId}/tracks`, "PUT", {
    uris: uris,
  });
}

// Crée une nouvelle playlist
async function createPlaylist(name, tracksUri) {
  const user = await fetchWebApi("v1/me", "GET");

  const playlist = await fetchWebApi(
    `v1/users/${user.id}/playlists`,
    "POST",
    {
      name: name,
      description: "Top 15 auto-généré",
      public: false
    }
  );

  await fetchWebApi(
    `v1/playlists/${playlist.id}/tracks`,
    "POST",
    { uris: tracksUri }
  );

  return playlist;
}


// --- 6. ROUTE PRINCIPALE /run-script ---
app.get('/run-script', async (req, res) => {
  if (!access_token) return res.redirect('/login');

  const TARGET = "Top 15 - Dernières 4 semaines";

  try {
    const tracks = await getTopTracks();
    const uris = tracks.map(t => t.uri);

    const existing = await findPlaylistByName(TARGET);

    if (existing) {
      await replaceTracks(existing.id, uris);
      res.send(
        `Playlist mise à jour ! <a href="${existing.external_urls.spotify}">Voir</a>`
      );
    } else {
      const playlist = await createPlaylist(TARGET, uris);
      res.send(
        `Playlist créée ! <a href="${playlist.external_urls.spotify}">Voir</a>`
      );
    }

  } catch (err) {
    console.error("Erreur script:", err);
    res.send("Erreur lors du script.");
  }
});


// --- 7. Serveur HTTPS ---
console.log("Génération certificat auto-signé...");

const attrs = [{ name: "commonName", value: "127.0.0.1.nip.io" }];
const pems = selfsigned.generate(attrs, { days: 365 });

const options = {
  key: pems.private,
  cert: pems.cert
};

https.createServer(options, app).listen(port, () => {
  console.log("Serveur HTTPS OK !");
  console.log("➡️ LANCEZ : https://127.0.0.1.nip.io:8888/login");
});
