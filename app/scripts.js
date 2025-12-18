// =============================
// MODAL CONFIRM
// =============================
function kpConfirm(text) {
    return new Promise(resolve => {
        const modal = $("#modal-confirm");
        const label = $("#modal-confirm-text");
        const btnOK = $("#modal-confirm-ok");
        const btnCancel = $("#modal-confirm-cancel");

        label.textContent = text;
        modal.classList.remove("hidden");

        const close = (result) => {
            modal.classList.add("hidden");
            btnOK.onclick = null;
            btnCancel.onclick = null;
            resolve(result);
        };

        btnOK.onclick = () => close(true);
        btnCancel.onclick = () => close(false);
    });
}

// =============================
// MODAL INPUT
// =============================
function kpPrompt(text, initial = "") {
    return new Promise(resolve => {
        const modal = $("#modal-input");
        const label = $("#modal-input-text");
        const textarea = $("#modal-input-value");
        const btnOK = $("#modal-input-ok");
        const btnCancel = $("#modal-input-cancel");

        label.textContent = text;
        textarea.value = initial;
        modal.classList.remove("hidden");

        const close = (result) => {
            modal.classList.add("hidden");
            btnOK.onclick = null;
            btnCancel.onclick = null;
            resolve(result);
        };

        btnOK.onclick = () => close(textarea.value.trim());
        btnCancel.onclick = () => close(null);
    });
}

// =============================
// TOAST
// =============================
function kpToast(msg, time = 3000) {
    const toast = $("#kp-toast");
    toast.textContent = msg;
    toast.classList.add("show");

    setTimeout(() => {
        toast.classList.remove("show");
    }, time);
}
