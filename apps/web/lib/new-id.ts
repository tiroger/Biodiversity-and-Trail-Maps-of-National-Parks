/** A random id. crypto.randomUUID is missing on plain http addresses, such as this computer's address on the home Wi-Fi. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
