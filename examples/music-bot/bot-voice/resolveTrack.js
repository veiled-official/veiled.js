const SPOTIFY_TRACK = /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]+)/i;
const SPOTIFY_ANY = /^https?:\/\/open\.spotify\.com\//i;
const USER_AGENT = 'Mozilla/5.0';

const ENTITIES = { '&amp;': '&', '&quot;': '"', '&#x27;': "'", '&#39;': "'", '&lt;': '<', '&gt;': '>' };
const decodeEntities = (text) => text.replace(/&(?:amp|quot|lt|gt|#x27|#39);/g, (entity) => ENTITIES[entity]);

function metaContent(html, property) {
  const pattern = new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, 'i');
  const match = html.match(pattern);
  return match ? decodeEntities(match[1]).trim() : null;
}

const toTrack = (title, artist) => ({
  query: `${title} ${artist ?? ''} audio`.replace(/\s+/g, ' ').trim(),
  label: artist ? `${title} - ${artist}` : title,
});

async function fetchSpotify(url, headers = {}) {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en', ...headers }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('Spotify did not return the track details.');
  return response;
}

async function resolveSpotifyTrack(url) {
  const id = url.match(SPOTIFY_TRACK)[1];
  const trackUrl = `https://open.spotify.com/track/${id}`;

  const html = await (await fetchSpotify(trackUrl)).text();
  const title = metaContent(html, 'og:title');
  if (title) return toTrack(title, metaContent(html, 'og:description')?.split('\u00B7')[0]?.trim());

  const oembed = await (await fetchSpotify(`https://open.spotify.com/oembed?url=${encodeURIComponent(trackUrl)}`)).json();
  if (!oembed?.title) throw new Error('Could not read the Spotify track details.');
  return toTrack(oembed.title);
}

export async function resolveTrackInput(input) {
  if (SPOTIFY_TRACK.test(input)) return resolveSpotifyTrack(input);
  if (SPOTIFY_ANY.test(input)) throw new Error('Only Spotify track links work. Albums and playlists are not supported.');
  return { query: input, label: null };
}
