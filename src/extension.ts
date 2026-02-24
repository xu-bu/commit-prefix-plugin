import * as vscode from "vscode";
import * as cp from "child_process";
import * as path from "path";

// Get current git branch name for a given workspace folder
async function getCurrentBranch(cwd: string): Promise<string | null> {
  return new Promise((resolve) => {
    cp.exec("git rev-parse --abbrev-ref HEAD", { cwd }, (err, stdout) => {
      if (err) {
        resolve(null);
      } else {
        resolve(stdout.trim());
      }
    });
  });
}

// Extract ticket ID from branch name using configured regex
function extractTicket(branch: string, pattern: string): string | null {
  try {
    const regex = new RegExp(pattern, "i");
    const match = branch.match(regex);
    return match ? match[0].toUpperCase() : null;
  } catch {
    vscode.window.showErrorMessage(
      `Commit Prefix: Invalid regex pattern "${pattern}"`,
    );
    return null;
  }
}

// Format the prefix using the configured format string
function formatPrefix(ticket: string, format: string): string {
  return format.replace("{ticket}", ticket);
}

// Get the active git repository's working directory
async function getWorkspaceCwd(): Promise<string | null> {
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
  const pattern: string = config.get("pattern") ?? "[A-Z0-9]+-[0-9]+";
  const format: string = config.get("format") ?? "{ticket}: ";

  // Get cwd
  const cwd = await getWorkspaceCwd();
  if (!cwd) {
    vscode.window.showWarningMessage("Commit Prefix: No git repository found.");
    return;
  }

  // Get branch
  const branch = await getCurrentBranch(cwd);
  if (!branch) {
    vscode.window.showWarningMessage(
      "Commit Prefix: Could not determine current branch.",
    );
    return;
  }

  // Extract ticket
  const ticket = extractTicket(branch, pattern);
  if (!ticket) {
    vscode.window.showWarningMessage(
      `Commit Prefix: No ticket ID matching "${pattern}" found in branch "${branch}".`,
    );
    return;
  }

  const prefix = formatPrefix(ticket, format);

  // Access the git extension API to get/set commit message
  const gitExtension = vscode.extensions.getExtension("vscode.git");
  if (!gitExtension) {
    vscode.window.showErrorMessage(
      "Commit Prefix: Git extension not available.",
    );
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

  const currentMessage: string = repo.inputBox.value ?? "";

  // Avoid duplicate prefix
  if (currentMessage.startsWith(prefix)) {
    vscode.window.showInformationMessage(
      `Commit Prefix: Prefix "${prefix}" already present.`,
    );
    return;
  }

  // Prepend the prefix
  repo.inputBox.value = prefix + currentMessage;

  vscode.window.setStatusBarMessage(
    `✔ Commit prefix inserted: ${prefix}`,
    3000,
  );
}

export function activate(context: vscode.ExtensionContext) {
  console.log("Commit Prefix from Branch extension activated.");

  const disposable = vscode.commands.registerCommand(
    "commitPrefix.insertPrefix",
    insertPrefix,
  );

  context.subscriptions.push(disposable);

  // Auto-insert on branch change if enabled
  const gitExtension = vscode.extensions.getExtension("vscode.git");
  if (gitExtension) {
    const activate = async () => {
      const git = gitExtension.isActive
        ? gitExtension.exports
        : await gitExtension.activate();

      const api = git.getAPI(1);

      api.repositories.forEach((repo: any) => {
        // Watch for HEAD changes (branch switches)
        repo.state.onDidChange(async () => {
          const config = vscode.workspace.getConfiguration("commitPrefix");
          const autoInsert: boolean = config.get("autoInsert") ?? false;
          if (autoInsert) {
            await insertPrefix();
          }
        });
      });
    };

    if (gitExtension.isActive) {
      activate();
    } else {
      gitExtension.activate().then(activate);
    }
  }
}

export function deactivate() {}
