// --- 1. Importations ---
const express = require('express');
const https = require('https');
const selfsigned = require('selfsigned');
const cors = require('cors');

const app = express();
const port = process.env.PORT || 8888;


// --- 2. Variables d'environnement ---
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const REDIRECT_URI = process.env.REDIRECT_URI; 
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://www.baptiste-boin.fr';

if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
  console.error("❌ ERREUR : CLIENT_ID, CLIENT_SECRET ou REDIRECT_URI manquant.");
  process.exit(1);
}


// --- 3. Sécurité CORS (portfolio autorisé) ---
app.use(cors({ origin: FRONTEND_URL }));

let access_token = '';


// --- 4. Fonctions Spotify ---
async function fetchWebApi(endpoint, method = "GET", body = null) {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `https://api.spotify.com/${endpoint}`;

  const res = await fetch(url, {
    method,
    headers: {
      "Authorization": `Bearer ${access_token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : null,
  });

  if (!res.ok) {
    let err = {};
    try { err = await res.json(); } catch {}
    throw new Error(`Spotify ${res.status}: ${JSON.stringify(err)}`);
  }

  if (res.status === 204) return {};
  return await res.json();
}

async function getTopTracks() {
  const data = await fetchWebApi(
    "v1/me/top/tracks?time_range=short_term&limit=15"
  );
  return data.items;
}

async function findPlaylistByName(name) {
  let url = "v1/me/playlists?limit=50";

  while (url) {
    const data = await fetchWebApi(url);
    const found = data.items.find(p => p.name === name);
    if (found) return found;

    url = data.next; // déjà URL complète
  }
  return null;
}

async function createPlaylist(name, tracksUri) {
  const user = await fetchWebApi("v1/me");

  const playlist = await fetchWebApi(`v1/users/${user.id}/playlists`, "POST", {
    name,
    description: "Top 15 auto-généré",
    public: false
  });

  await fetchWebApi(`v1/playlists/${playlist.id}/tracks`, "POST", {
    uris: tracksUri
  });

  return playlist;
}

async function replaceTracks(playlistId, uris) {
  return fetchWebApi(`v1/playlists/${playlistId}/tracks`, "PUT", { uris });
}


// --- 5. Routes ---
// A. Login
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
    scope,
    redirect_uri: REDIRECT_URI,
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params}`);
});


// B. Callback
app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.send("Erreur : aucun code reçu.");

  try {
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Authorization":
          "Basic " + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        code,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code"
      })
    });

    const data = await tokenRes.json();

    if (!tokenRes.ok) {
      return res.send(`Erreur Auth Spotify : ${data.error_description}`);
    }

    access_token = data.access_token;

    res.redirect('/run-script');

  } catch (err) {
    console.error(err);
    res.send("Erreur serveur.");
  }
});


// C. Exécution du script
app.get('/run-script', async (req, res) => {
  if (!access_token) return res.redirect('/login');

  const TARGET_NAME = "Top 15 - Dernières 4 semaines";

  try {
    const tracks = await getTopTracks();
    const uris = tracks.map(t => t.uri);

    const existing = await findPlaylistByName(TARGET_NAME);

    if (existing) {
      await replaceTracks(existing.id, uris);
      return res.send(`Playlist mise à jour ! <a href="${existing.external_urls.spotify}" target="_blank">Ouvrir</a>`);
    } else {
      const p = await createPlaylist(TARGET_NAME, uris);
      return res.send(`Playlist créée ! <a href="${p.external_urls.spotify}" target="_blank">Ouvrir</a>`);
    }

  } catch (err) {
    console.error(err);
    res.status(500).send("Erreur : " + err.message);
  }
});


// --- 6. Serveur ---
// Récupère l'origine publique depuis REDIRECT_URI (ex: https://api.baptiste-boin.fr)
const PUBLIC_ORIGIN = (() => {
  try {
    return new URL(REDIRECT_URI).origin;
  } catch (err) {
    return null;
  }
})();

if (process.env.NODE_ENV === "production") {
  app.listen(port, () => {
    console.log(`PROD : Serveur lancé sur le port ${port} (interne)`);
    if (PUBLIC_ORIGIN) {
      console.log(`URL publique (REDIRECT / origine) : ${PUBLIC_ORIGIN}`);
      console.log(`Assure-toi que Spotify a bien : ${PUBLIC_ORIGIN}/callback`);
    } else {
      console.log("REDIRECT_URI introuvable ou invalide — vérifie ta variable d'environnement.");
    }
  });
} else {
  console.log("DEV : Génération certificat HTTPS local…");
  const pems = selfsigned.generate([{ name: "commonName", value: "localhost" }], { days: 365 });

  https.createServer({ key: pems.private, cert: pems.cert }, app)
    .listen(port, () => {
      console.log(`DEV : https://localhost:${port}`);
      if (PUBLIC_ORIGIN) console.log(`(REDIRECT_URI configurée : ${REDIRECT_URI})`);
    });
}
