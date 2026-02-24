"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const cp = __importStar(require("child_process"));
// Get current git branch name for a given workspace folder
async function getCurrentBranch(cwd) {
    return new Promise((resolve) => {
        cp.exec("git rev-parse --abbrev-ref HEAD", { cwd }, (err, stdout) => {
            if (err) {
                resolve(null);
            }
            else {
                resolve(stdout.trim());
            }
        });
    });
}
// Extract ticket ID from branch name using configured regex
function extractTicket(branch, pattern) {
    try {
        const regex = new RegExp(pattern, "i");
        const match = branch.match(regex);
        return match ? match[0].toUpperCase() : null;
    }
    catch {
        vscode.window.showErrorMessage(`Commit Prefix: Invalid regex pattern "${pattern}"`);
        return null;
    }
}
// Format the prefix using the configured format string
function formatPrefix(ticket, format) {
    return format.replace("{ticket}", ticket);
}
// Get the active git repository's working directory
async function getWorkspaceCwd() {
    const gitExtension = vscode.extensions.getExtension("vscode.git");
    if (!gitExtension) {
        return null;
    }
    const git = gitExtension.isActive
        ? gitExtension.exports
        : await gitExtension.activate();
    const api = git.getAPI(1);
    const repos = api.repositories;
    if (!repos || repos.length === 0) {
        return null;
    }
    // Use the first (or focused) repository
    const repo = repos[0];
    return repo.rootUri.fsPath;
}
async function insertPrefix() {
    const config = vscode.workspace.getConfiguration("commitPrefix");
    const pattern = config.get("pattern") ?? "[A-Z0-9]+-[0-9]+";
    const format = config.get("format") ?? "{ticket}: ";
    // Get cwd
    const cwd = await getWorkspaceCwd();
    if (!cwd) {
        vscode.window.showWarningMessage("Commit Prefix: No git repository found.");
        return;
    }
    // Get branch
    const branch = await getCurrentBranch(cwd);
    if (!branch) {
        vscode.window.showWarningMessage("Commit Prefix: Could not determine current branch.");
        return;
    }
    // Extract ticket
    const ticket = extractTicket(branch, pattern);
    if (!ticket) {
        vscode.window.showWarningMessage(`Commit Prefix: No ticket ID matching "${pattern}" found in branch "${branch}".`);
        return;
    }
    const prefix = formatPrefix(ticket, format);
    // Access the git extension API to get/set commit message
    const gitExtension = vscode.extensions.getExtension("vscode.git");
    if (!gitExtension) {
        vscode.window.showErrorMessage("Commit Prefix: Git extension not available.");
        return;
    }
    const git = gitExtension.isActive
        ? gitExtension.exports
        : await gitExtension.activate();
    const api = git.getAPI(1);
    const repo = api.repositories[0];
    if (!repo) {
        vscode.window.showWarningMessage("Commit Prefix: No active repository.");
        return;
    }
    const currentMessage = repo.inputBox.value ?? "";
    // Avoid duplicate prefix
    if (currentMessage.startsWith(prefix)) {
        vscode.window.showInformationMessage(`Commit Prefix: Prefix "${prefix}" already present.`);
        return;
    }
    // Prepend the prefix
    repo.inputBox.value = prefix + currentMessage;
    vscode.window.setStatusBarMessage(`✔ Commit prefix inserted: ${prefix}`, 3000);
}
function activate(context) {
    console.log("Commit Prefix from Branch extension activated.");
    const disposable = vscode.commands.registerCommand("commitPrefix.insertPrefix", insertPrefix);
    context.subscriptions.push(disposable);
    // Auto-insert on branch change if enabled
    const gitExtension = vscode.extensions.getExtension("vscode.git");
    if (gitExtension) {
        const activate = async () => {
            const git = gitExtension.isActive
                ? gitExtension.exports
                : await gitExtension.activate();
            const api = git.getAPI(1);
            api.repositories.forEach((repo) => {
                // Watch for HEAD changes (branch switches)
                repo.state.onDidChange(async () => {
                    const config = vscode.workspace.getConfiguration("commitPrefix");
                    const autoInsert = config.get("autoInsert") ?? false;
                    if (autoInsert) {
                        await insertPrefix();
                    }
                });
            });
        };
        if (gitExtension.isActive) {
            activate();
        }
        else {
            gitExtension.activate().then(activate);
        }
    }
}
function deactivate() { }
//# sourceMappingURL=extension.js.map