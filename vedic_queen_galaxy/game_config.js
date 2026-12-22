// game_config.js
// Единый источник данных: фракции, корабли, турели, снаряды, планеты
// Все функции createModel / createVisuals находятся ЗДЕСЬ

window.GameConfig = {

    factions: {
        'player':      { id: 'player',      name: 'Ведическое Королевство',   allies: ['vedic_squad'], enemies: ['imperial'] },
        'vedic_squad': { id: 'vedic_squad', name: 'Эскадра Ведического Флота', allies: ['player'],     enemies: ['imperial'] },
        'imperial':    { id: 'imperial',    name: 'Имперский Гарнизон',        allies: [],             enemies: ['player', 'vedic_squad'] },
        'anarchist':   { id: 'anarchist',   name: 'Анархисты',                allies: [],             enemies: ['player', 'vedic_squad', 'imperial'] },
        'neutral':     { id: 'neutral',     name: 'Нейтралы',                 allies: [],             enemies: [] }
    },

    ships: {
        'fighter': {
            hp: 25, maxHp: 25, hitRadius: 4, score: 100, markerSize: 28,
            thrust: 45, weaponType: 'default', behavior: 'guardian', strategyPower: 10,
            createModel: () => {
                const g = new THREE.Group();
                g.add(new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 10), new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0x222222, roughness: 0.4, metalness: 0.8 })));
                const pm = new THREE.MeshStandardMaterial({ color: 0x999999, emissive: 0x111111, metalness: 0.9, roughness: 0.5 });
                const pg = new THREE.CylinderGeometry(2.5, 2.5, 0.2, 6);
                const lp = new THREE.Mesh(pg, pm); lp.position.set(-3, 0, 0); lp.rotation.z = Math.PI / 2; g.add(lp);
                const rp = lp.clone(); rp.position.set(3, 0, 0); g.add(rp);
                const ck = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), new THREE.MeshStandardMaterial({ color: 0xaaaaaa, emissive: 0x555555 })); ck.position.set(0, 1, 0); g.add(ck);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'interceptor': {
            hp: 40, maxHp: 40, hitRadius: 5, score: 200, markerSize: 36,
            thrust: 70, weaponType: 'default', behavior: 'guardian', strategyPower: 15,
            createModel: () => {
                const g = new THREE.Group();
                const bd = new THREE.Mesh(new THREE.ConeGeometry(1.2, 4, 8), new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0x222233, roughness: 0.3, metalness: 0.9 })); bd.rotation.x = Math.PI / 2; g.add(bd);
                const wm = new THREE.MeshStandardMaterial({ color: 0x999999, emissive: 0x111122, metalness: 0.95, roughness: 0.4 });
                const wg = new THREE.BoxGeometry(0.3, 4, 3);
                const lw = new THREE.Mesh(wg, wm); lw.position.set(-2.2, 0, 0); lw.rotation.z = 0.3; g.add(lw);
                const rw = lw.clone(); rw.position.set(2.2, 0, 0); rw.rotation.z = -0.3; g.add(rw);
                const ck = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), new THREE.MeshStandardMaterial({ color: 0xaaaaaa, emissive: 0x888888 })); ck.position.set(0, 0, 1.2); g.add(ck);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'destroyer': {
            hp: 150, maxHp: 150, hitRadius: 12, score: 500, markerSize: 60, barYOffset: 12,
            thrust: 25, weaponType: 'heavy_laser', behavior: 'guardian', strategyPower: 50,
            createModel: () => {
                const g = new THREE.Group();
                const hs = new THREE.Shape(); hs.moveTo(-8, 0); hs.lineTo(8, 0); hs.lineTo(0, 14); hs.lineTo(-8, 0);
                const hm = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 3, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0x112233, metalness: 0.7, roughness: 0.5 }));
                hm.rotation.x = Math.PI / 2; hm.position.z = -1.5; g.add(hm);
                const br = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 3), new THREE.MeshStandardMaterial({ color: 0x999999, emissive: 0x223344, metalness: 0.8 })); br.position.set(0, 0, 8); g.add(br);
                for (let i = -1; i <= 1; i++) { const en = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2, 8), new THREE.MeshStandardMaterial({ color: 0xcccccc, emissive: 0x88aaff, emissiveIntensity: 1.5 })); en.rotation.x = Math.PI / 2; en.position.set(i * 3, 0, -2); g.add(en); }
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'robot': {
            hp: 5, maxHp: 5, hitRadius: 3.5, score: 150, markerSize: 22, barYOffset: 4,
            weaponType: 'robot_laser', behavior: 'orbital_guard', strategyPower: 5,
            createModel: () => {
                const g = new THREE.Group();
                g.add(new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3388cc, emissive: 0x114466, metalness: 0.9, roughness: 0.3 })));
                const eye = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff2200 })); eye.position.set(0, 0, 1.9); g.add(eye);
                const el = new THREE.PointLight(0xff2200, 1, 15); el.position.set(0, 0, 2.2); g.add(el);
                const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.2, 8, 24), new THREE.MeshStandardMaterial({ color: 0x66aaff, emissive: 0x224488, metalness: 0.95, roughness: 0.2 })); ring.rotation.x = Math.PI / 2; g.add(ring); g.userData.ring = ring;
                const cm = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.9 });
                const cg = new THREE.CylinderGeometry(0.2, 0.2, 1, 6);
                const cl = new THREE.Mesh(cg, cm); cl.rotation.x = Math.PI / 2; cl.position.set(-1.5, 0, 1.5); g.add(cl);
                const cr = cl.clone(); cr.position.set(1.5, 0, 1.5); g.add(cr);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'vedic_guardian': {
            hp: 60, maxHp: 60, hitRadius: 4, score: 150, markerSize: 28,
            thrust: 60, weaponType: 'default', behavior: 'guardian', guardTarget: 'player', strategyPower: 25,
            createModel: () => {
                const g = new THREE.Group();
                const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xaa6600, roughness: 0.2, metalness: 1.0 });
                const body = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 8), bodyMat);
                body.rotation.x = Math.PI / 2; g.add(body);
                const wingMat = new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x0088aa, transparent: true, opacity: 0.9 });
                const wingGeo = new THREE.BoxGeometry(0.2, 3, 1.5);
                const lw = new THREE.Mesh(wingGeo, wingMat); lw.position.set(-1.8, 0, 0.5); lw.rotation.z = 0.4; g.add(lw);
                const rw = lw.clone(); rw.position.set(1.8, 0, 0.5); rw.rotation.z = -0.4; g.add(rw);
                const core = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); core.position.set(0, 0.5, 1); g.add(core);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'vedic_sentinel': {
            hp: 90, maxHp: 90, hitRadius: 6, score: 300, markerSize: 36,
            thrust: 55, weaponType: 'default', behavior: 'guardian', guardTarget: 'player', strategyPower: 35,
            createModel: () => {
                const g = new THREE.Group();
                const mat = new THREE.MeshStandardMaterial({ color: 0xeebb00, emissive: 0x885500, roughness: 0.3, metalness: 0.9 });
                const left = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 5, 8), mat);
                left.rotation.x = Math.PI / 2; left.position.set(-1.5, 0, 0); g.add(left);
                const right = left.clone(); right.position.set(1.5, 0, 0); g.add(right);
                const ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.3, 8, 24), new THREE.MeshBasicMaterial({ color: 0x00ffcc })); ring.position.z = -1; g.add(ring);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        },
        'vedic_praetorian': {
            hp: 250, maxHp: 250, hitRadius: 10, score: 800, markerSize: 60, barYOffset: 12,
            thrust: 40, weaponType: 'heavy_laser', behavior: 'guardian', guardTarget: 'player', strategyPower: 80,
            createModel: () => {
                const g = new THREE.Group();
                const mat = new THREE.MeshStandardMaterial({ color: 0xd4af37, emissive: 0x664400, roughness: 0.4, metalness: 0.8 });
                const center = new THREE.Mesh(new THREE.BoxGeometry(4, 6, 8), mat);
                center.rotation.x = Math.PI / 2; g.add(center);
                const side = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 6), new THREE.MeshStandardMaterial({ color: 0x00aaff, emissive: 0x004488 }));
                side.position.set(-4, 0, 0); g.add(side);
                const side2 = side.clone(); side2.position.set(4, 0, 0); g.add(side2);
                const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 4, 8), new THREE.MeshBasicMaterial({ color: 0xffaa00 }));
                cannon.rotation.x = Math.PI / 2; cannon.position.set(0, 0, 5); g.add(cannon);
                g.traverse((obj) => { if (obj.isMesh) obj.frustumCulled = false; });
                return g;
            }
        }
    },

    turrets: {
        'surface_laser': {
            hp: 5, maxHp: 5, range: 600, damage: 10,
            createModel: () => {
                const g = new THREE.Group();
                const b = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0x445566, roughness: 0.7, metalness: 0.8 })); b.position.y = 0.75; g.add(b);
                const th = new THREE.Group(); th.position.y = 1.5;
                const hd = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 10), new THREE.MeshStandardMaterial({ color: 0x667788, emissive: 0x223344, metalness: 0.9, roughness: 0.4 })); th.add(hd);
                const bm = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.95, roughness: 0.3 });
                const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 3.5, 8), bm); bl.rotation.x = Math.PI / 2; bl.position.set(-0.6, 0, 2); th.add(bl);
                const br = bl.clone(); br.position.set(0.6, 0, 2); th.add(br);
                const gm = new THREE.MeshBasicMaterial({ color: 0xff2200 });
                const gl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), gm); gl.position.set(-0.6, 0, 3.7); th.add(gl);
                const gr = gl.clone(); gr.position.set(0.6, 0, 3.7); th.add(gr);
                g.add(th); g.userData.turretHead = th;
                return g;
            }
        }
    },

    projectiles: {
        'default':     { color: 0xffaa00, speed: 10 },
        'heavy_laser': { color: 0x00ff00, speed: 10 },
        'robot_laser': { color: 0x00ccff, speed: 11 }
    },

    planets: {
        'saturn_prime': {
            name: 'Сатурн Прайм',
            radius: 200,
            gravityMu: 2.4e6,
            color: 0xd4a574,
            position: { x: 0, y: 0, z: -800 },
            defense: {
                robots: [{ count: 10, orbitRadius: 371 }],
                fleet: [
                    { type: 'fighter',     count: 90,  faction: 'imperial' },
                    { type: 'interceptor', count: 120, faction: 'imperial' },
                    { type: 'destroyer',   count: 75,  faction: 'imperial' }
                ],
                turrets: { type: 'surface_laser', count: 12 },
                alliedFleet: [
                    { type: 'vedic_guardian',   count: 25, faction: 'vedic_squad' },
                    { type: 'vedic_sentinel',   count: 25, faction: 'vedic_squad' },
                    { type: 'vedic_praetorian', count: 15, faction: 'vedic_squad' }
                ]
            },
            createVisuals: (radius) => {
                const group = new THREE.Group();
                group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.MeshStandardMaterial({ color: 0xd4a574, roughness: 0.8, metalness: 0.1, emissive: 0x332211 })));
                group.add(new THREE.Mesh(new THREE.SphereGeometry(radius * 1.02, 48, 32), new THREE.MeshBasicMaterial({ color: 0xffcc88, transparent: true, opacity: 0.15, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })));
                [{ inner: 1.3, outer: 1.6, color: 0xc8a878, opacity: 0.7 }, { inner: 1.65, outer: 2.1, color: 0xe8c898, opacity: 0.85 }, { inner: 2.15, outer: 2.18, color: 0x111111, opacity: 0.3 }, { inner: 2.2, outer: 2.7, color: 0xd4b888, opacity: 0.6 }, { inner: 2.75, outer: 2.9, color: 0xaa9070, opacity: 0.25 }].forEach(layer => {
                    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * layer.inner, radius * layer.outer, 128), new THREE.MeshStandardMaterial({ color: layer.color, side: THREE.DoubleSide, transparent: true, opacity: layer.opacity, roughness: 0.9, emissive: new THREE.Color(layer.color).multiplyScalar(0.1) })); ring.rotation.x = -Math.PI / 2; ring.rotation.y = 0.15; group.add(ring);
                });
                for (let i = 0; i < 12; i++) { const bandY = (Math.random() - 0.5) * radius * 1.6; const shade = 0.7 + Math.random() * 0.3; const band = new THREE.Mesh(new THREE.TorusGeometry(Math.sqrt(radius * radius - bandY * bandY) * 0.99, 3 + Math.random() * 8, 8, 64), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.83 * shade, 0.65 * shade, 0.45 * shade), roughness: 0.9, transparent: true, opacity: 0.4 })); band.position.y = bandY; band.rotation.x = Math.PI / 2; group.add(band); }
                group.traverse(o => { if (o.isMesh && o.material && 'fog' in o.material) o.material.fog = false; });
                return group;
            }
        }
    },

    balance: {
        productionRate: 5,
        maxShipsPerPlanet: 200,
        aiSafetyMargin: 1.2,
        combatBonusDefender: 1.3
    }
};
