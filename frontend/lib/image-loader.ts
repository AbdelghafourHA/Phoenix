// How next/image builds the address of every picture (set in next.config.ts).
//
// Pictures that live on Cloudinary are resized and compressed BY CLOUDINARY:
//   w_<width>  the size the visitor's screen needs, never more
//   f_auto     AVIF or WebP when the browser understands it, else JPEG
//   q_auto     the smallest file that still looks the same
//   c_limit    never enlarge a small picture
// Cloudinary keeps each size on its CDN, so the website server (and Vercel's
// paid image optimizer) is not involved at all.
//
// Pictures of this site (/public) are served as they are, as static files.
// Keep them small (under ~200 KB): nothing resizes them.

type LoaderProps = { src: string; width: number; quality?: number };

const UPLOAD = "/image/upload/";
const VIDEO_UPLOAD = "/video/upload/";

export default function imageLoader({ src, width }: LoaderProps): string {
  // A file of this site: the width is added only so next/image knows the
  // loader reads it (a static file ignores it)
  if (!src.startsWith("https://res.cloudinary.com/")) {
    return `${src}${src.includes("?") ? "&" : "?"}w=${Math.round(width)}`;
  }

  const transform = `f_auto,q_auto,c_limit,w_${Math.round(width)}`;

  const imageAt = src.indexOf(UPLOAD);
  if (imageAt !== -1) {
    const cut = imageAt + UPLOAD.length;
    return `${src.slice(0, cut)}${transform}/${src.slice(cut)}`;
  }

  // The first picture of a video (its poster): so_0 = second 0, as a JPG
  const videoAt = src.indexOf(VIDEO_UPLOAD);
  if (videoAt !== -1) {
    const cut = videoAt + VIDEO_UPLOAD.length;
    const rest = src.slice(cut).replace(/\.[a-z0-9]+(\?.*)?$/i, ".jpg");
    return `${src.slice(0, cut)}so_0,${transform}/${rest}`;
  }

  return src;
}
