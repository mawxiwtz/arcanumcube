// The browser resolves Three.js via its import map. Extensions register their
// bindings synchronously so theme factories can be called before cube.init().
const pending = new Set();

export async function ready() {
    await Promise.all(Array.from(pending, (load) => load()));
}

ready.register = (initialize) => {
    let loading;
    const load = () => {
        loading ??= initialize().then(
            () => pending.delete(load),
            (error) => {
                loading = undefined;
                throw error;
            }
        );
        return loading;
    };
    pending.add(load);
};
