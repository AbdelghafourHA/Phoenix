// Addresses of a product video, as the player and the poster need them.
//
// The upload prepares an mp4 (h264) copy in the background
// (backend utils/productMedia.ts, VIDEO_EAGER). Asking for exactly that copy
// means the phone gets a file it can play and no new conversion is paid for.
// Keep the two texts identical.
const VIDEO_UPLOAD = "/video/upload/";
const PLAY = "f_mp4,vc_h264,q_auto,c_limit,h_1280,w_1280";

const split = (url: string): [string, string] | null => {
  const at = url.indexOf(VIDEO_UPLOAD);
  if (at === -1 || !url.startsWith("https://res.cloudinary.com/")) return null;
  const cut = at + VIDEO_UPLOAD.length;
  return [url.slice(0, cut), url.slice(cut)];
};

const withExtension = (path: string, extension: string) =>
  path.replace(/\.[a-z0-9]+(\?.*)?$/i, `.${extension}`);

// The file to play
export function videoPlayUrl(url: string): string {
  const parts = split(url);
  if (!parts) return url;
  return `${parts[0]}${PLAY}/${withExtension(parts[1], "mp4")}`;
}

// The first picture of the video, shown before it plays (and as a thumbnail)
export function videoPosterUrl(url: string, width = 1080): string {
  const parts = split(url);
  if (!parts) return "";
  return `${parts[0]}so_0,f_jpg,q_auto,c_limit,w_${width}/${withExtension(
    parts[1],
    "jpg"
  )}`;
}
