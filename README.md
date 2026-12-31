# E-Signature Attendance System

Baduriya Central College, Mawanella. A static website on GitHub Pages with Firebase (Authentication and Cloud Firestore).

- `assets/firebase-config.js`: Firebase web app settings
- `firestore.rules`: database rules; publish them in Firebase console > Firestore > Rules
- Admins: create the user in Firebase Authentication, then add a document in the `admins` collection whose ID is the user's UID

Teacher names and timetables are not stored in this repository. An admin uploads the timetable PDF on the website.

Uses pdf.js 3.11.174 (Apache-2.0) and the Firebase JavaScript SDK (Apache-2.0).
