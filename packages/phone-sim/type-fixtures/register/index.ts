// `<phone-sim>` for a page that only defines it: the tag, its properties and its event come with that one import.
import "@n-uf/phone-sim/element/register";

const phone = document.querySelector("phone-sim");
if (phone) phone.orientation = "landscape";
phone?.addEventListener("phone-sim-change", ({ detail }) => console.log(detail.safe.top));
// @ts-expect-error an element of another name has no phone in it
console.log(document.querySelector("phone-simulator")?.orientation);
export { phone };
