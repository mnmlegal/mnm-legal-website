/* Waits until typing pauses before running a search, so a long list is
   not redrawn on every key press. */
export function debounce(action, wait = 200) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => action(...args), wait);
    };
}
