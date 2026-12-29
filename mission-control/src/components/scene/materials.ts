import * as THREE from 'three';
export function makeCanvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d')!, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}


export function trainMaterials(disposeLater: (texture: THREE.Texture) => THREE.Texture, rnd: () => number) {
    const brushedTex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const c = cv.getContext('2d')!;
      c.fillStyle = '#808080';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        const v = 90 + Math.floor(rnd() * 90);
        c.fillStyle = `rgba(${v},${v},${v},0.35)`;
        c.fillRect(rnd() * 256, 0, 1, 256);
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return disposeLater(t);
    })();
    return {
      alu: new THREE.MeshStandardMaterial({ color: '#aeb4bc', metalness: .55, roughness: 0.75, roughnessMap: brushedTex, envMapIntensity: 1.1 }),
      steel: new THREE.MeshStandardMaterial({ color: '#d7dade', metalness: .6, roughness: 0.2 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c9ad66', metalness: .65, roughness: 0.3 }),
      pcb: new THREE.MeshStandardMaterial({ color: '#17603b', metalness: 0.1, roughness: 0.55 }),
      pcbBlue: new THREE.MeshStandardMaterial({ color: '#1c4fa3', metalness: 0.1, roughness: 0.5 }),
      pcbPurple: new THREE.MeshStandardMaterial({ color: '#6b3fb8', metalness: 0.1, roughness: 0.5 }),
      black: new THREE.MeshStandardMaterial({ color: '#15171a', metalness: 0.1, roughness: 0.6 }),
      cell: new THREE.MeshStandardMaterial({ color: '#2a66c9', metalness: 0.2, roughness: 0.35 }),
      ceramic: new THREE.MeshStandardMaterial({ color: '#d8cfb4', metalness: 0, roughness: 0.6 }),
      cord: new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.9 }),
      smdTan: new THREE.MeshStandardMaterial({ color: '#b89a6a', metalness: 0.1, roughness: 0.5 }),
      tape: new THREE.MeshStandardMaterial({ color: '#202327', metalness: 0, roughness: 0.45 }),
      signal: new THREE.MeshStandardMaterial({ color: '#ffd02e', metalness: 0, roughness: 0.6 }),
      label: new THREE.MeshStandardMaterial({ color: '#e9ecef', metalness: 0, roughness: 0.5 }),
      red: new THREE.MeshStandardMaterial({ color: '#c62828', metalness: 0, roughness: 0.5 }),
    };

}
