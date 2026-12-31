// Arabic keyboards type ٠١٢٣. Turn them into 0123.
export const toLatinDigits = (text) => text.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
export const digitsOnly = (text) => toLatinDigits(text).replace(/\D/g, "");

// "+20 100 000 0112" -> "01000000112". The same rules as clean_phone in Django.
export const cleanPhone = (typed) =>
  toLatinDigits(typed).replace(/[\s()-]/g, "").replace(/^(\+|00)?20(?=1)/, "0");

export const phoneText = (phone = "") => phone.replace(/^(\d{3})(\d{4})(\d{4})$/, "$1 $2 $3");
