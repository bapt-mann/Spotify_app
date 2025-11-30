// Authorization token that must have been created previously. See : https://developer.spotify.com/documentation/web-api/concepts/authorization
const token = 'BQAwz4imQtuZGlNIYlv-aM2kgCZb4Hk2zf0sgo6J55rtAggue9U3v_tuuRiN3xsxtjqntGXN699UpEHI3wuAlSs2exgyxhBDH4UonH5SCvhmOKmgp8G5AwLhxGPSfuUxObMTtwgyMnKx9-91BgWbdyARS4kNRrTQAbn-bvy93tSoDNWZzqLdmVa_msdOQXG9LPpwr9z2PKqQmizDpl23keWiBH9hJLS08LFPoy8Srf0D3JzTDVp3CbZHi97jPfIqAHUnOXJtqcM8dyyUQYgfOFgIHBOzRUOo9Ygx2dkxfBlXKDIdwjDuOEN8KxfqtF1LO5GujmSl';
async function fetchWebApi(endpoint, method, body) {
  const res = await fetch(`https://api.spotify.com/${endpoint}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    method,
    body:JSON.stringify(body)
  });
  return await res.json();
}

const tracksUri = [
  'spotify:track:4viq3sWkLNRpfxAJ5JzKvw','spotify:track:5inKSD0Oz1NXIrph2SiaBv','spotify:track:2fDvxV1N7SxQYbWNrN7YJl','spotify:track:3vefdW0Zsk57Qn0qxXeVCI','spotify:track:0rD6qppNaJNGmVCzWdasNQ'
];

async function createPlaylist(tracksUri){
  const { id: user_id } = await fetchWebApi('v1/me', 'GET')

  const playlist = await fetchWebApi(
    `v1/users/${user_id}/playlists`, 'POST', {
      "name": "My top tracks playlist",
      "description": "Playlist created by the tutorial on developer.spotify.com",
      "public": false
  })

  await fetchWebApi(
    `v1/playlists/${playlist.id}/tracks?uris=${tracksUri.join(',')}`,
    'POST'
  );

  return playlist;
}

const createdPlaylist = await createPlaylist(tracksUri);
console.log(createdPlaylist.name, createdPlaylist.id);
