let THREE, GLTFLoader;

(() => {
  const fileInput = document.getElementById("avatar3dFile");
  const canvas = document.getElementById("avatar3dCanvas");
  const stage = document.getElementById("avatar3dStage");
  const placeholder = document.getElementById("avatar3dPlaceholder");
  const status = document.getElementById("avatar3dStatus");
  if (!fileInput || !canvas || !stage || !status) return;

  let renderer, scene, camera, model, mixer, clock, currentUrl = "";
  let setupPromise = null;
  let bones = {};
  let boneCount = 0;
  let boneNames = [];
  let morphTargets = [];
  const restPose = new Map();
  let activeMotion = "idle";
  let motionStart = 0;
  let speaking = false;
  let actions = [];
  const buttons = [...document.querySelectorAll("[data-avatar-motion]")];
  const callScreen = document.querySelector(".companion-screen");
  const portrait = document.querySelector("#companionAvatar");
  const stageHome = stage.parentElement;
  const stageHomeNext = stage.nextElementSibling;
  let callViewActive = false;
  let callViewRequested = false;

  function setCallView(active) {
    callViewRequested = active;
    if (!model || !callScreen || callViewActive === active) return;
    callViewActive = active;
    if (active) {
      stage.classList.add("avatar3d-call-stage");
      callScreen.appendChild(stage);
      if (portrait) portrait.hidden = true;
      placeholder.hidden = true;
      say("Agnes 3D aktif di panggilan. Gerakan kepala dan rahang mengikuti suara.");
    } else {
      stage.classList.remove("avatar3d-call-stage");
      if (stageHomeNext && stageHomeNext.parentElement === stageHome) stageHome.insertBefore(stage, stageHomeNext);
      else stageHome.appendChild(stage);
      if (portrait) portrait.hidden = false;
      say("Tampilan panggilan 3D ditutup; model tetap tersimpan di perangkat.");
    }
  }
  window.addEventListener("dewasaai:avatar-call", event => setCallView(Boolean(event.detail?.active)));

  const DB_NAME = "dewasaai-avatar-storage";
  const DB_STORE = "models";

  function openAvatarDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DB_STORE)) {
          request.result.createObjectStore(DB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Penyimpanan lokal tidak tersedia."));
    });
  }

  async function saveAvatarFile(file) {
    const db = await openAvatarDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put({ blob: file, name: file.name, type: file.type || "model/gltf-binary", savedAt: Date.now() }, "agnes");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan GLB."));
        tx.onabort = () => reject(tx.error || new Error("Penyimpanan GLB dibatalkan."));
      });
    } finally {
      db.close();
    }
  }

  async function readAvatarFile() {
    const db = await openAvatarDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const request = tx.objectStore(DB_STORE).get("agnes");
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error("Gagal membaca GLB tersimpan."));
      });
    } finally {
      db.close();
    }
  }

  const say = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = error ? "true" : "false";
  };

  // Export the locally stored Agnes GLB so it can be edited externally or shared by the owner.
  const exportButton = document.createElement("button");
  exportButton.type = "button";
  exportButton.textContent = "Unduh GLB Agnes tersimpan";
  exportButton.className = "avatar3d-export";
  exportButton.addEventListener("click", async () => {
    try {
      const saved = await readAvatarFile();
      if (!saved?.blob) {
        say("Belum ada file GLB Agnes yang tersimpan di perangkat ini.", true);
        return;
      }
      const downloadUrl = URL.createObjectURL(saved.blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = saved.name || "Agnes.glb";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
      say("Unduhan GLB Agnes dimulai. Setelah terunduh, kirim file tersebut ke percakapan ini.");
    } catch (error) {
      say("Tidak dapat mengambil GLB dari penyimpanan browser. Buka DewasaAI pada perangkat dan browser yang sama.", true);
    }
  });
  fileInput.closest(".avatar3d-upload")?.insertAdjacentElement("afterend", exportButton);

  async function setup() {
    if (renderer) return;
    if (setupPromise) return setupPromise;
    setupPromise = (async () => {
      const [threeModule, loaderModule] = await Promise.all([
        import("https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"),
        import("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/GLTFLoader.js")
      ]);
      THREE = threeModule;
      GLTFLoader = loaderModule.GLTFLoader;
      renderer = new THREE.WebGLRenderer({
        canvas, antialias: false, alpha: true, powerPreference: "low-power"
      });
      const mobile = window.matchMedia("(max-width: 700px)").matches;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;
      scene = new THREE.Scene();
      scene.background = new THREE.Color("#111c2c");
      camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
      camera.position.set(0, 1.25, 4.2);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x43516a, 2.1));
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(2, 4, 3);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xb8c9ff, 1.1);
      fill.position.set(-3, 2, -2);
      scene.add(fill);
      clock = new THREE.Clock();
      const resize = () => {
        const w = Math.max(1, stage.clientWidth);
        const h = Math.max(260, stage.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      new ResizeObserver(resize).observe(stage);
      resize();
    })();
    try {
      await setupPromise;
    } catch (error) {
      setupPromise = null;
      throw error;
    }
  }

  function findRig(root) {
    bones = {};
    boneCount = 0;
    boneNames = [];
    morphTargets = [];
    restPose.clear();
    root.traverse(obj => {
      if (obj.isBone) {
        restPose.set(obj, { rotation: obj.rotation.clone(), position: obj.position.clone() });
        boneCount++;
        boneNames.push(obj.name);
        const n = obj.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (/hips|pelvis/.test(n)) bones.hips ||= obj;
        if (/spine/.test(n)) bones.spine ||= obj;
        if (/chest|upperchest/.test(n)) bones.chest ||= obj;
        if (/neck/.test(n)) bones.neck ||= obj;
        if (/head/.test(n)) bones.head ||= obj;
        if (/jaw|mandible/.test(n)) bones.jaw ||= obj;
        if (/leftupperarm|leftarm|upperarml/.test(n)) bones.leftArm ||= obj;
        if (/rightupperarm|rightarm|upperarmr/.test(n)) bones.rightArm ||= obj;
        if (/leftforearm|lowerarml/.test(n)) bones.leftForearm ||= obj;
        if (/rightforearm|lowerarmr/.test(n)) bones.rightForearm ||= obj;
        if (/leftupleg|leftthigh|thighl/.test(n)) bones.leftLeg ||= obj;
        if (/rightupleg|rightthigh|thighr/.test(n)) bones.rightLeg ||= obj;
      }
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        Object.entries(obj.morphTargetDictionary).forEach(([name, index]) => {
          if (/mouthopen|jawopen|visemeaa|visemeoh|mouth_a/i.test(name)) {
            morphTargets.push({ influences: obj.morphTargetInfluences, index });
          }
        });
      }
    });
  }

  function fitModel(root) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    root.scale.setScalar(2.45 / maxDim);
    root.position.sub(center.multiplyScalar(root.scale.x));
    root.position.y += 0.05;
    camera.position.set(0, 1.15, 3.9);
    camera.lookAt(0, 1.05, 0);
  }

  async function loadModel(file) {
    if (!file || !/\.glb$/i.test(file.name)) {
      say("Pilih berkas GLB dari ekspor model 3D Agnes.", true);
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      say("Ukuran model melebihi 80 MB. Ekspor ulang dengan ukuran lebih kecil.", true);
      return;
    }
    say("Memuat model 3D di perangkat…");
    const url = URL.createObjectURL(file);
    try {
      await setup();
      const gltf = await new GLTFLoader().loadAsync(url);
      if (model) {
        scene.remove(model);
        mixer?.stopAllAction();
      }
      model = gltf.scene;
      scene.add(model);
      renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.elapsedTime;
        if (mixer) mixer.update(dt);
        animateRig(t);
        renderer.render(scene, camera);
      });
      fitModel(model);
      findRig(model);
      mixer = gltf.animations.length ? new THREE.AnimationMixer(model) : null;
      actions = gltf.animations.map(clip => ({ name: clip.name, action: mixer.clipAction(clip) }));
      placeholder.hidden = true;
      buttons.forEach(button => button.disabled = false);
      const rigInfo = boneCount ? `${boneCount} tulang terdeteksi, ${Object.keys(bones).length} bagian tubuh dikenali.` : "Tidak ada tulang/rig pada file ini.";
      const animInfo = actions.length ? `${actions.length} animasi bawaan: ${actions.map(item => item.name).join(", ")}.` : "Tidak ada animasi bawaan.";
      window.dewasaaiAvatar3DReady = true;
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-ready", { detail: { bones: boneCount, animations: actions.length, morphTargets: morphTargets.length } }));
      say(`Agnes dimuat. ${rigInfo} ${animInfo}` + (!boneCount && !actions.length ? " Model ini perlu di-rig agar bisa bergerak." : ""));
      if (callViewRequested) setCallView(true);
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = url;
      if (fileInput.files?.[0] === file) {
        try {
          await saveAvatarFile(file);
          say("Model 3D berhasil dimuat dan disimpan di perangkat. Akan dimuat otomatis saat halaman dibuka kembali.");
        } catch (storageError) {
          say("Model berhasil dimuat, tetapi browser gagal menyimpan file untuk sesi berikutnya. Periksa ruang penyimpanan browser.", true);
        }
      }
    } catch (error) {
      URL.revokeObjectURL(url);
      say("Model gagal dibuka. Pastikan file GLB valid dan tidak rusak.", true);
    }
  }

  function selectMotion(name) {
    if (!model) {
      say("Unggah model GLB Agnes terlebih dahulu.", true);
      return;
    }
    activeMotion = name;
    motionStart = clock ? clock.elapsedTime : 0;
    if (mixer) {
      mixer.stopAllAction();
      const pattern = name === "idle" ? /idle|stand|breath/i :
        name === "wave" ? /wave|greet|hello/i :
        name === "walk" ? /walk|run/i :
        name === "dance" ? /dance/i : /turn|spin/i;
      const match = actions.find(item => pattern.test(item.name));
      if (match) {
        match.action.reset().fadeIn(0.2).play();
        say("Memutar animasi bawaan: " + match.name);
        return;
      }
    }
    if (!boneCount && !actions.length) {
      say("Agnes belum bisa bergerak karena file GLB tidak memiliki tulang/rig atau animasi. Perlu proses rigging terlebih dahulu.", true);
      return;
    }
    say("Perintah gerak: " + ({idle:"diam",wave:"melambaikan tangan",turn:"berputar",dance:"menari",walk:"berjalan"}[name] || name) + ".");
  }

  function applyBonePose(bone, offset = {}) {
    if (!bone) return;
    const base = restPose.get(bone);
    if (!base) return;
    bone.rotation.set(
      base.rotation.x + (offset.x || 0),
      base.rotation.y + (offset.y || 0),
      base.rotation.z + (offset.z || 0),
      base.rotation.order
    );
    bone.position.copy(base.position);
    if (offset.yPosition) bone.position.y += offset.yPosition;
  }

  function animateRig(t) {
    if (!model) return;
    const elapsed = t - motionStart;
    const wave = activeMotion === "wave";
    const dance = activeMotion === "dance";
    const walk = activeMotion === "walk";
    const turn = activeMotion === "turn";
    const nod = activeMotion === "nod";
    const bow = activeMotion === "bow";
    const clap = activeMotion === "clap";

    // Always build motion on top of the model's original rig pose.
    // This prevents different skeletons from being forced into zero-rotation poses.
    applyBonePose(bones.head, {
      y: turn ? Math.sin(elapsed * 2.2) * 0.55 : 0,
      x: nod ? Math.sin(elapsed * 7) * 0.18 : speaking ? Math.sin(t * 9) * 0.025 : 0
    });
    applyBonePose(bones.jaw, { x: speaking ? 0.10 + Math.abs(Math.sin(t * 11)) * 0.16 : 0 });
    applyBonePose(bones.spine, {
      z: dance ? Math.sin(t * 5) * 0.08 : walk ? Math.sin(t * 7) * 0.04 : 0,
      x: bow ? Math.sin(Math.min(elapsed, 1.1) * Math.PI / 1.1) * 0.28 : 0
    });
    applyBonePose(bones.leftArm, {
      z: wave ? -1.15 + Math.sin(t * 7) * 0.38 : clap ? -0.8 + Math.sin(elapsed * 9) * 0.25 : dance ? Math.sin(t * 5) * 0.7 : walk ? Math.sin(t * 7) * 0.35 : 0
    });
    applyBonePose(bones.rightArm, {
      z: wave ? 0.15 : clap ? 0.8 - Math.sin(elapsed * 9) * 0.25 : dance ? -Math.sin(t * 5) * 0.7 : walk ? -Math.sin(t * 7) * 0.35 : 0
    });
    applyBonePose(bones.leftForearm, { x: wave ? Math.sin(t * 8) * 0.5 : 0 });
    applyBonePose(bones.rightForearm, { x: dance ? Math.sin(t * 5) * 0.5 : 0 });
    applyBonePose(bones.hips, {
      y: turn ? elapsed * 1.4 : 0,
      yPosition: walk || dance ? Math.abs(Math.sin(t * (walk ? 7 : 5))) * 0.035 : 0
    });

    const mouth = speaking ? 0.18 + Math.abs(Math.sin(t * 10)) * 0.48 : 0;
    morphTargets.forEach(target => { target.influences[target.index] = mouth; });
  }

  let savedAvatarRecord = null;
  let restorePromise = null;
  window.dewasaaiLoadAvatar3D = loadModel;
  window.dewasaaiAvatar3DReady = false;
  window.dewasaaiAvatar3DStored = false;
  window.dewasaaiEnsureAvatar3D = async () => {
    if (window.dewasaaiAvatar3DReady) return true;
    if (restorePromise) return restorePromise;
    restorePromise = (async () => {
      const saved = savedAvatarRecord || await readAvatarFile();
      if (!saved?.blob) return false;
      const restored = new File([saved.blob], saved.name || "Agnes.glb", {
        type: saved.type || "model/gltf-binary",
        lastModified: saved.savedAt || Date.now()
      });
      say("Menyiapkan Agnes 3D untuk panggilan…");
      await loadModel(restored);
      return Boolean(window.dewasaaiAvatar3DReady);
    })();
    try {
      return await restorePromise;
    } finally {
      restorePromise = null;
    }
  };
  fileInput.addEventListener("change", () => loadModel(fileInput.files?.[0]));

  // Check only the IndexedDB record at startup. Defer expensive GLB parsing and GPU setup
  // until the user opens a 3D call, keeping the rest of the app responsive.
  (async () => {
    try {
      savedAvatarRecord = await readAvatarFile();
      if (!savedAvatarRecord?.blob) return;
      window.dewasaaiAvatar3DStored = true;
      say("Model Agnes tersimpan di perangkat. Akan dimuat saat panggilan dimulai.");
      window.dispatchEvent(new CustomEvent("dewasaai:avatar-stored"));
    } catch (error) {
      say("Model tersimpan belum dapat diperiksa. Anda dapat memilih ulang file GLB.", true);
    }
  })();
  buttons.forEach(button => button.addEventListener("click", () => selectMotion(button.dataset.avatarMotion)));
  window.addEventListener("dewasaai:avatar-command", event => {
    const text = String(event.detail?.text || "").toLowerCase();
    const patterns = [
      [/lambaikan|melambaikan|dadah|melambai|sapa|menyapa|hai|halo/, "wave"],
      [/berputar|putar badan|turn around/, "turn"],
      [/menari|joget|dance/, "dance"],
      [/berjalan|jalan ke depan|melangkah|maju/, "walk"],
      [/angguk|mengangguk|geleng|menggeleng/, "nod"],
      [/membungkuk|bungkuk|hormat/, "bow"],
      [/tepuk tangan|bertepuk tangan|clap/, "clap"],
      [/diam|berhenti bergerak|stop bergerak/, "idle"]
    ];
    const match = patterns.find(([regex]) => regex.test(text));
    if (match) selectMotion(match[1]);
  });
  window.addEventListener("dewasaai:avatar-speaking", event => {
    speaking = Boolean(event.detail?.speaking);
  });
  window.addEventListener("beforeunload", () => {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    renderer?.dispose();
  });
})();
