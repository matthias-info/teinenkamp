// Entry point: build the form, restore saved values and start the wizard.
import { renderForm } from "./ui/form.js";
import { initTouchBehaviour } from "./ui/touch.js";
import { initUpdateCheck } from "./ui/update.js";
import { initWizard } from "./ui/wizard.js";

initTouchBehaviour();
renderForm();
initWizard();
initUpdateCheck();
