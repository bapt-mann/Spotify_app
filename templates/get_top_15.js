// --- ÉTAPE 1 : Configuration ---
// REMPLACEZ CECI par votre nouveau jeton d'accès
const token = 'VOTRE_NOUVEAU_TOKEN_ICI';

// Le nom exact de la playlist que nous allons chercher ou créer
const TARGET_PLAYLIST_NAME = "Top 15 - Dernières 4 semaines";

// --- Fonctions "Helper" ---

/**
 * Fonction générique pour appeler l'API Web de Spotify.
 */
async function fetchWebApi(endpoint, method, body) {
  const res = await fetch(`http://googleusercontent.com/spotify.com/9{endpoint}`, {
    headers: {
      'Content-Type': 'application/json', // Ajouté pour les requêtes POST/PUT
      Authorization: `Bearer ${token}`,
    },
    method,
    body: JSON.stringify(body)
  });
  
  if (!res.ok) {
    throw new Error(`Erreur API: ${res.status} ${res.statusText}`);
  }
  
  const contentType = res.headers.get("content-type");
  if (contentType && contentType.indexOf("application/json") !== -1) {
    return await res.json();
  }
  return {};
}

/**
 * Récupère les 15 titres les plus écoutés (4 dernières semaines).
 */
async function getTopTracks() {
  const data = await fetchWebApi(
    'v1/me/top/tracks?time_range=short_term&limit=15', 'GET'
  );
  if (!data.items) {
    throw new Error("Impossible de récupérer les top tracks.");
  }
  return data.items;
}

/**
 * Cherche une playlist par son nom exact dans la bibliothèque de l'utilisateur.
 * Gère la pagination (les playlists peuvent être sur plusieurs "pages" de résultats).
 * @param {string} name - Le nom de la playlist à trouver.
 * @returns {object|null} - L'objet playlist s'il est trouvé, sinon null.
 */
async function findPlaylistByName(name) {
  let url = 'v1/me/playlists?limit=50'; // Demande 50 playlists à la fois (max)
  
  while (url) {
    const data = await fetchWebApi(url, 'GET');
    
    // Cherche dans la page actuelle
    const playlist = data.items.find(p => p.name === name);
    if (playlist) {
      return playlist;
    }
    
    // Prépare l'URL pour la page suivante, ou null s'il n'y en a pas
    url = data.next;
  }
  
  return null;
}

/**
 * Remplace tous les titres d'une playlist existante.
 * @param {string} playlistId - L'ID de la playlist à mettre à jour.
 * @param {string[]} tracksUri - Le tableau des nouveaux URIs de titres.
 */
async function replaceTracksInPlaylist(playlistId, tracksUri) {
  // L'endpoint pour remplacer les titres utilise la méthode PUT
  await fetchWebApi(
    `v1/playlists/${playlistId}/tracks`,
    'PUT', // PUT remplace tout le contenu, POST ajoute
    {
      "uris": tracksUri
    }
  );
}

/**
 * Crée une nouvelle playlist et y ajoute les titres.
 * @param {string[]} tracksUri - Un tableau d'URI de titres Spotify.
 */
async function createNewPlaylist(tracksUri) {
  const { id: user_id } = await fetchWebApi('v1/me', 'GET');

  const playlist = await fetchWebApi(
    `v1/users/${user_id}/playlists`, 'POST', {
      "name": TARGET_PLAYLIST_NAME, // Utilise le nom défini au début
      "description": "Top 15 auto-généré des 4 dernières semaines.",
      "public": false
    }
  );

  // Ajoute les titres à la playlist qui vient d'être créée
  await fetchWebApi(
    `v1/playlists/${playlist.id}/tracks`,
    'POST',
    {
      "uris": tracksUri
    }
  );

  return playlist;
}

// --- Logique principale ---

async function main() {
  try {
    console.log("1. Récupération de vos 15 meilleurs titres...");
    const topTracks = await getTopTracks();
    const tracksUri = topTracks.map(track => track.uri);
    
    console.log(`Trouvé ${tracksUri.length} titres.`);
    
    console.log(`2. Recherche de la playlist "${TARGET_PLAYLIST_NAME}"...`);
    const existingPlaylist = await findPlaylistByName(TARGET_PLAYLIST_NAME);
    
    if (existingPlaylist) {
      // La playlist existe
      console.log(`Playlist trouvée (ID: ${existingPlaylist.id}). Mise à jour des titres...`);
      await replaceTracksInPlaylist(existingPlaylist.id, tracksUri);
      
      console.log("--- SUCCÈS ---");
      console.log(`Playlist "${existingPlaylist.name}" mise à jour !`);
      console.log(`URL: ${existingPlaylist.external_urls.spotify}`);
      
    } else {
      // La playlist n'existe pas
      console.log("Playlist non trouvée. Création d'une nouvelle playlist...");
      const newPlaylist = await createNewPlaylist(tracksUri);
      
      console.log("--- SUCCÈS ---");
      console.log(`Playlist créée: ${newPlaylist.name}`);
      console.log(`URL: ${newPlaylist.external_urls.spotify}`);
    }

  } catch (error) {
    console.error("\nUne erreur est survenue :");
    console.error(error.message);
  }
}

// Démarre le script
main();