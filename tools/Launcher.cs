using System;
using System.Diagnostics;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using System.Security.Cryptography;
using System.Text;

[assembly: AssemblyVersion("2.1.0.0")]
[assembly: AssemblyFileVersion("2.1.0.0")]
static class Launcher {
    [DllImport("user32.dll")]
    static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    const uint WM_CLOSE = 0x0010;

    static void Error(string text) {
        MessageBox.Show(text, "WhatHappen", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    static string PickFolderModern(string title, string initialDir) {
        using (var owner = new Form {
            Text = string.IsNullOrEmpty(title) ? "选择文件夹" : title,
            TopMost = true,
            ShowInTaskbar = true,
            FormBorderStyle = FormBorderStyle.None,
            StartPosition = FormStartPosition.CenterScreen,
            Opacity = 0.0,
            Size = new Size(1, 1)
        })
        using (var ofd = new OpenFileDialog {
            Title = string.IsNullOrEmpty(title) ? "选择文件夹" : title,
            AutoUpgradeEnabled = true,
            CheckFileExists = false,
            CheckPathExists = true,
            ValidateNames = false
        }) {
            if (!string.IsNullOrEmpty(initialDir) && Directory.Exists(initialDir)) {
                ofd.InitialDirectory = initialDir;
            }
            try {
                var asm = typeof(FileDialog).Assembly;
                var flags = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;
                var createVista = typeof(OpenFileDialog).GetMethod("CreateVistaDialog", flags);
                var onBefore = typeof(FileDialog).GetMethod("OnBeforeVistaDialog", flags);
                var iDlg = asm.GetType("System.Windows.Forms.FileDialogNative+IFileDialog");
                var iItem = asm.GetType("System.Windows.Forms.FileDialogNative+IShellItem");
                var fosType = asm.GetType("System.Windows.Forms.FileDialogNative+FOS");
                var sigdnType = asm.GetType("System.Windows.Forms.FileDialogNative+SIGDN");
                if (createVista != null && onBefore != null && iDlg != null && iItem != null && fosType != null && sigdnType != null) {
                    object vista = createVista.Invoke(ofd, null);
                    onBefore.Invoke(ofd, new[] { vista });
                    object[] getArgs = new object[] { null };
                    iDlg.GetMethod("GetOptions").Invoke(vista, getArgs);
                    uint opts = Convert.ToUInt32(getArgs[0]) | 0x20u | 0x40u;
                    iDlg.GetMethod("SetOptions").Invoke(vista, new[] { Enum.ToObject(fosType, opts) });
                    owner.Show();
                    owner.Activate();
                    SetForegroundWindow(owner.Handle);
                    int hr = (int)iDlg.GetMethod("Show").Invoke(vista, new object[] { owner.Handle });
                    if (hr == 0) {
                        object[] resArgs = new object[] { null };
                        iDlg.GetMethod("GetResult").Invoke(vista, resArgs);
                        if (resArgs[0] != null) {
                            object[] nameArgs = new object[] { Enum.Parse(sigdnType, "SIGDN_FILESYSPATH"), null };
                            iItem.GetMethod("GetDisplayName").Invoke(resArgs[0], nameArgs);
                            return nameArgs[1] as string;
                        }
                    }
                    return null;
                }
            } catch {
                // Fall back to standard OpenFileDialog folder selection trick below.
            }
            ofd.FileName = "选择此文件夹";
            owner.Show();
            owner.Activate();
            SetForegroundWindow(owner.Handle);
            if (ofd.ShowDialog(owner) == DialogResult.OK && !string.IsNullOrEmpty(ofd.FileName)) {
                return Directory.Exists(ofd.FileName) ? ofd.FileName : Path.GetDirectoryName(ofd.FileName);
            }
            return null;
        }
    }

    static string ShowCloseDialog(Icon appIcon) {
        using (var form = new Form {
            Text = "关闭 WhatHappen",
            Icon = appIcon,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            StartPosition = FormStartPosition.CenterScreen,
            MaximizeBox = false,
            MinimizeBox = false,
            TopMost = true,
            ShowInTaskbar = true,
            ClientSize = new Size(420, 224),
            Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular)
        }) {
            var heading = new Label {
                Text = "关闭 WhatHappen",
                Location = new Point(22, 18),
                AutoSize = true,
                Font = new Font("Microsoft YaHei UI", 10f, FontStyle.Bold)
            };
            var rbTray = new RadioButton {
                Text = "最小化到托盘",
                Location = new Point(26, 52),
                AutoSize = true,
                Checked = true
            };
            var rbExit = new RadioButton {
                Text = "关闭程序",
                Location = new Point(26, 82),
                AutoSize = true
            };
            var warn = new Label {
                Text = "提示：关闭程序后将无法使用已连接的外部平台账号。",
                Location = new Point(24, 114),
                Size = new Size(372, 32),
                ForeColor = Color.FromArgb(200, 45, 45),
                Font = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Regular)
            };
            var cbRemember = new CheckBox {
                Text = "记住我的选择",
                Location = new Point(24, 152),
                AutoSize = true
            };
            var btnOk = new Button {
                Text = "确定",
                DialogResult = DialogResult.OK,
                Location = new Point(236, 184),
                Size = new Size(76, 28)
            };
            var btnCancel = new Button {
                Text = "取消",
                DialogResult = DialogResult.Cancel,
                Location = new Point(320, 184),
                Size = new Size(76, 28)
            };
            form.Controls.AddRange(new Control[] { heading, rbTray, rbExit, warn, cbRemember, btnOk, btnCancel });
            form.AcceptButton = btnOk;
            form.CancelButton = btnCancel;
            form.Shown += (s, e) => { form.Activate(); SetForegroundWindow(form.Handle); };
            var dr = form.ShowDialog();
            if (dr != DialogResult.OK) return "close:cancel:0";
            string action = rbExit.Checked ? "exit" : "tray";
            string rem = cbRemember.Checked ? "1" : "0";
            return "close:" + action + ":" + rem;
        }
    }

    static void CloseAppBrowserWindows() {
        var pids = new System.Collections.Generic.HashSet<uint>();
        foreach (string name in new[] { "chrome", "msedge", "brave" }) {
            try {
                foreach (var proc in Process.GetProcessesByName(name)) {
                    try { pids.Add((uint)proc.Id); }
                    catch { } finally { proc.Dispose(); }
                }
            } catch { }
        }
        if (pids.Count == 0) return;
        EnumWindows((hWnd, lParam) => {
            try {
                if (!IsWindowVisible(hWnd)) return true;
                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                if (!pids.Contains(pid)) return true;
                var sb = new StringBuilder(256);
                if (GetWindowText(hWnd, sb, sb.Capacity) > 0 &&
                    sb.ToString().StartsWith("WhatHappen", StringComparison.OrdinalIgnoreCase)) {
                    PostMessage(hWnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                }
            } catch { }
            return true;
        }, IntPtr.Zero);
    }

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (args.Length > 0 && args[0] == "--pick-folder") {
            try {
                string title = args.Length > 1 ? args[1] : "选择文件夹";
                string init = args.Length > 2 ? args[2] : "";
                string picked = PickFolderModern(title, init);
                if (!string.IsNullOrEmpty(picked)) {
                    byte[] bytes = Encoding.UTF8.GetBytes(picked);
                    using (Stream stdout = Console.OpenStandardOutput()) {
                        stdout.Write(bytes, 0, bytes.Length);
                        stdout.Flush();
                    }
                }
            } catch (Exception e) {
                try {
                    byte[] err = Encoding.UTF8.GetBytes(e.Message);
                    using (Stream stderr = Console.OpenStandardError()) {
                        stderr.Write(err, 0, err.Length);
                        stderr.Flush();
                    }
                } catch { }
                Environment.ExitCode = 1;
            }
            return;
        }
        try { Run(args); }
        catch (Exception e) { Error(e.Message); }
    }

    static void Run(string[] args) {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string key;
        using (var hash = SHA256.Create())
            key = @"Local\WhatHappen-" + BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(root.ToUpperInvariant())));
        bool created;
        bool quiet = Array.IndexOf(args, "--background") >= 0;
        using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, key, out created))
        using (var stop = new EventWaitHandle(false, EventResetMode.AutoReset, key + "-stop")) {
            if (Array.IndexOf(args, "--exit") >= 0) { stop.Set(); return; }
            if (!created) { if (!quiet) open.Set(); return; }
            if (!File.Exists(Path.Combine(root, "app.mjs"))) {
                Error("请完整解压 WhatHappen，保留 exe 同目录下的 app.mjs 和其他文件。"); return;
            }
            string node = Path.Combine(root, "runtime", "node.exe");
            if (!File.Exists(node)) {
                node = null;
                foreach (string dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
                    string candidate = Path.Combine(dir.Trim().Trim('"'), "node.exe");
                    if (Path.IsPathRooted(candidate) && File.Exists(candidate)) { node = candidate; break; }
                }
            }
            if (node == null) { Error("缺少运行环境，请完整解压便携版，保留 runtime 文件夹。"); return; }
            var info = new ProcessStartInfo(node, "app.mjs ui --tray" + (quiet ? " --quiet" : "")) {
                WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8
            };
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            info.EnvironmentVariables.Remove("NODE_PATH");
            using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
            using (var menu = new ContextMenuStrip())
            using (var tray = new NotifyIcon { Icon = icon, Text = "WhatHappen", ContextMenuStrip = menu })
            using (var timer = new System.Windows.Forms.Timer { Interval = 250 })
            using (var child = Process.Start(info)) {
                int askClosePending = 0;
                bool dialogShowing = false;
                bool userStopping = false;
                child.OutputDataReceived += (s, e) => {
                    if (e.Data == "WH_TRAY_ASK_CLOSE") Interlocked.Exchange(ref askClosePending, 1);
                };
                child.BeginOutputReadLine();
                child.BeginErrorReadLine();
                try {
                    menu.Items.Add("打开复盘", null, (s, e) => open.Set());
                    menu.Items.Add("退出 WhatHappen", null, (s, e) => { userStopping = true; stop.Set(); });
                    tray.DoubleClick += (s, e) => open.Set();
                    tray.Visible = true;
                    timer.Tick += (s, e) => {
                        if (stop.WaitOne(0)) {
                            userStopping = true;
                            Application.ExitThread();
                            return;
                        }
                        if (child.HasExited) {
                            timer.Stop();
                            if (!userStopping && child.ExitCode != 0) {
                                Error("本地服务已停止。请运行 Start.cmd 查看具体原因。");
                            }
                            Application.ExitThread();
                            return;
                        }
                        if (open.WaitOne(0)) {
                            try { child.StandardInput.WriteLine("show"); }
                            catch (IOException) { Application.ExitThread(); }
                        }
                        if (!dialogShowing && Interlocked.Exchange(ref askClosePending, 0) == 1) {
                            dialogShowing = true;
                            try {
                                string reply = ShowCloseDialog(icon);
                                if (reply.StartsWith("close:exit:")) userStopping = true;
                                try { child.StandardInput.WriteLine(reply); }
                                catch (IOException) { Application.ExitThread(); }
                            } finally {
                                dialogShowing = false;
                            }
                        }
                    };
                    timer.Start();
                    Application.Run();
                } finally {
                    tray.Visible = false;
                    try { child.StandardInput.WriteLine("exit"); } catch { }
                    try { child.StandardInput.Close(); } catch { }
                    if (!child.WaitForExit(10000)) {
                        try { child.Kill(); } catch { }
                    }
                    CloseAppBrowserWindows();
                }
            }
        }
    }
}
