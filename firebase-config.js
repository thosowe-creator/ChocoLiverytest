// Existing Choco Livery project. These are public client identifiers, not admin secrets.
export const firebaseConfig = {
  apiKey: "AIzaSyB8Nn-SCdjfA_H-8hi_660UsjwTtxc0x8M",
  authDomain: "choco-livery-db.firebaseapp.com",
  projectId: "choco-livery-db",
  storageBucket: "choco-livery-db.firebasestorage.app",
  messagingSenderId: "480683436152",
  appId: "1:480683436152:web:8ca6284e189d6ae5bae58d"
};
export const cloudinary = { cloudName: "dfww41z3g", uploadPreset: "choco_livery_upload", maxBytes: 10 * 1024 * 1024 };

// compatibility: original email/password login and existing Firestore rules (public records only).
// strict: requires an admin claim/marker and the supplied administrator-only draft rules.
export const adminMode = 'compatibility';
