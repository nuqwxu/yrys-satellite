import * as THREE from 'three';
import { ENVELOPE, pleat } from './shreds';

export function makeEnvelopeGeometry(detail = true) {
  const geometry = new THREE.LatheGeometry(ENVELOPE.map(([r, y]) => new THREE.Vector2(r, y)), detail ? 96 : 56);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const f = pleat(x, y, z);
    position.setXYZ(i, x * f, y, z * f);
  }
  geometry.computeVertexNormals();
  // первый и последний столбец — одно и то же место: выравниваем нормали, иначе спереди видна вертикальная полоса
  const normal = geometry.attributes.normal;
  const rows = ENVELOPE.length, last = normal.count - rows;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    a.fromBufferAttribute(normal, i).add(b.fromBufferAttribute(normal, last + i)).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    normal.setXYZ(last + i, a.x, a.y, a.z);
  }
  return geometry;
}

/**
 * Плёнка: по центру шара сквозь неё просвечивает небо, к краю взгляд идёт вдоль плёнки, и она плотнее.
 * film — непрозрачность растянутой плёнки по центру. У лент (shred) к атрибуту aRelax прибавляется плотность сжатой резины.
 */
export function filmMaterial(base: THREE.MeshPhysicalMaterial, shred: boolean) {
  const film = { value: .9 };
  base.onBeforeCompile = (shader) => {
    shader.uniforms.film = film;
    if (shred) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRelax;\nvarying vec2 vRelax;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRelax = aRelax;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float film;${shred ? '\nvarying vec2 vRelax;' : ''}`)
      .replace('#include <opaque_fragment>', `
        float rim = 1.0 - abs(dot(normalize(vViewPosition), normal));
        float body = mix(film, .97, smoothstep(.12, .95, rim));
        ${shred ? 'body = mix(body, .93, vRelax.x) * vRelax.y; if (body < .01) discard;' : ''}
        diffuseColor.a *= body;
        #if NUM_DIR_LIGHTS > 0
          // резина пропускает свет: тень на ней мягкая, граница света не режет шар пополам
          float wrap = clamp(dot(normal, directionalLights[0].direction) * .5 + .5, 0., 1.);
          vec3 glow = diffuseColor.rgb * mix(vec3(.17, .235, .35), vec3(.80, .79, .765), smoothstep(.02, .98, wrap));
          outgoingLight = mix(outgoingLight, glow, ${shred ? '.55' : '.80'});
        #endif
        #include <opaque_fragment>`);
  };
  base.customProgramCacheKey = () => `yrys-film-${shred}`;
  return film;
}
