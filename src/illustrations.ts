import data from '../content/illustrations.json' with { type:'json' };

type Point = { x:number; y:number };
type Illustration = { width:number; height:number; spots?:Record<string,Point> };
const manifest:Record<string,Illustration> = data;

export function illustration(key:string) {
  return Object.hasOwn(manifest,key) ? manifest[key] : undefined;
}
export function imageFile(key:string) {
  return key+(illustration(key)?'.webp':'.png');
}
