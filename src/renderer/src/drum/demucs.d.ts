declare module 'demucs-web' {
  export class DemucsProcessor {
    constructor(options:object)
    loadModel(data:ArrayBuffer):Promise<{release():Promise<void>}>
    separate(l:Float32Array,r:Float32Array):Promise<Record<string,{left:Float32Array;right:Float32Array}>>
  }
}
