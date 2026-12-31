# 🎆 2027 Silent AR Fireworks & Party Hats

A browser-based, **100% silent & dog-friendly** New Year's Eve 2027 augmented reality web app built for phones (iPhone Safari & Android Chrome). Point your camera at friends, dogs, or surfaces to fit 3D New Year's hats, launch eye-laser & surface fireworks, and light 3D table party poppers — with zero sound so pups stay calm and happy.

<p align="center">
  <img src="docs/screenshot.png" alt="2027 Silent AR Fireworks & Party Hats Demo" width="320" />
</p>

## ✨ Features

- **100% Silent (Dog-Safe)**: Zero audio APIs or sound effects anywhere.
- **Multi-Human & Multi-Dog Tracking**: Uses on-device MediaPipe `FaceLandmarker` (3D head pose + eye landmarks for up to 6 people) and `ObjectDetector` (multi-dog tracking).
- **3 Switchable 3D New Year's 2027 Hats**: Party Cone, Velvet Top Hat, and 2027 Gold Crown (plus Hats Off), with a 3D depth-only head occluder so hats wrap naturally around heads.
- **Eye-Laser & Surface Fireworks**: Tap a tracked face (or **All Heads** / **Finale**) to fire twin rockets straight out of both eyes; tap floors or walls to shoot perpendicular 3D fireworks.
- **3D Table Party Poppers (`🧨 Popper`)**: Place festive 2027 party poppers on a table or floor, then tap them (or **Light All**) to watch the coiled fuse sizzle down and pop into rainbow confetti.
- **Real WebXR Surface AR (`🌐 Surface AR`)**: On WebXR-capable Android phones (e.g., Chrome with ARCore), switch into true 6DoF surface detection to anchor party poppers physically onto real tables and shoot perpendicular fireworks off real walls.
- **Mobile-First Controls & Photo Capture**: Portrait and landscape side-rail layouts, front/rear camera toggle, one-tap composite snapshot (Web Share / PNG download), and a built-in **Demo Room** (no camera required).

## 🚀 Local Development

```bash
npm install
```

Mobile browsers require **HTTPS** for camera access over local Wi-Fi. Generate a local self-signed certificate once:

```bash
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -keyout certs/key.pem -out certs/cert.pem -days 30 -nodes -subj "/CN=new-years-dog-ar"
```

Start the dev server on `0.0.0.0:8443`:

```bash
npm run dev
```

Open the printed `https://<your-lan-ip>:8443` URL on your phone (accept the self-signed certificate prompt once).

## 📦 Production Build & Netlify Deploy

```bash
npm run build
```

[netlify.toml](netlify.toml) is preconfigured (`npm run build` → `dist`, plus `application/wasm` and immutable cache headers for MediaPipe WASM/models). Connect the GitHub repo in Netlify for automatic HTTPS deployment.

## 📄 License

[MIT-0](LICENSE) (MIT No Attribution).
