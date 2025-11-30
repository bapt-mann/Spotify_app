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

async function getTopTracks(){
  // Endpoint reference : https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks
  return (await fetchWebApi(
    'v1/me/top/tracks?time_range=long_term&limit=5', 'GET'
  )).items;
}

const topTracks = await getTopTracks();
console.log(
  topTracks?.map(
    ({name, artists}) =>
      `${name} by ${artists.map(artist => artist.name).join(', ')}`
  )
);