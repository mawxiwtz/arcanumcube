// TypeScript 7.0's DOM library includes the WebGPU interfaces but omits these flag objects.
declare const GPUBufferUsage: {
    readonly MAP_READ: 0x0001;
    readonly COPY_SRC: 0x0004;
    readonly COPY_DST: 0x0008;
    readonly UNIFORM: 0x0040;
    readonly STORAGE: 0x0080;
};

declare const GPUMapMode: {
    readonly READ: 0x0001;
};
