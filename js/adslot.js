/* One house-ad slot, shown between rounds (on the results screen only).
   Deliberately dumb: a static image or a line of text and a link. No ad
   script, no tracking, no network call except the image itself. Leave
   HOUSE_AD as null and the slot never appears; fill it in and it does. */

export const HOUSE_AD = null;

/* Copy this shape into HOUSE_AD when you have something to show:
{
  text: "Fancy another thirty seconds?",           // also the link's label
  href: "https://example.com/another-game/",        // http(s), "/" or "./" only
  image: "./images/house-ad.png",                   // optional: 728×90 or 300×250
  alt: "Play Another Game",                         // used when there is an image
}
*/

const SAFE_HREF = /^(https?:\/\/|\/|\.\/)/i;

/** Paint `ad` into `node`. Returns true when something was shown. */
export function renderAdSlot(node, ad = HOUSE_AD) {
  if (!node) return false;

  try {
    if (!ad || !ad.href || !SAFE_HREF.test(ad.href)) {
      node.textContent = "";
      node.classList.add("is-hidden");
      return false;
    }

    const link = document.createElement("a");
    link.className = "ad-slot__link";
    link.href = ad.href;
    link.target = "_blank";
    link.rel = "noopener sponsored";

    if (ad.image) {
      const img = document.createElement("img");
      img.className = "ad-slot__img";
      img.src = ad.image;
      img.alt = ad.alt || ad.text || "Advertisement";
      img.loading = "lazy";
      img.decoding = "async";
      /* a broken image must not leave an empty box behind */
      img.addEventListener("error", () => node.classList.add("is-hidden"), { once: true });
      link.append(img);
    } else {
      const text = document.createElement("span");
      text.className = "ad-slot__text";
      text.textContent = ad.text || "Advertise here";
      link.append(text);
    }

    const label = document.createElement("span");
    label.className = "ad-slot__label";
    label.textContent = "Ad";

    node.replaceChildren(label, link);
    node.classList.remove("is-hidden");
    return true;
  } catch {
    node.classList.add("is-hidden");
    return false;
  }
}
