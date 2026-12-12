// Daykey Setup: a small per-user installer with its own window.
// Built twice from this file by scripts/build-installer.mjs:
//   "Uninstall Daykey.exe"   no payload; removes Daykey.
//   "Daykey-Setup-x.y.z.exe" carries the app (7z, LZMA2), 7za.exe and the uninstaller.
// Targets .NET Framework 4.x, which ships with Windows 10 and 11, so nothing else is needed.
// C# 5 only (the compiler that comes with Windows): no string interpolation or ?. operators.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Shell;
using Microsoft.Win32;
using WPath = System.Windows.Shapes.Path;

[assembly: AssemblyTitle("Daykey Setup")]
[assembly: AssemblyProduct("Daykey")]
[assembly: AssemblyCompany("Daykey")]
[assembly: AssemblyDescription("Installs Daykey, a day planner for 3D, VFX and film artists")]

namespace DaykeySetup
{
    static class Info
    {
        public const string AppName = "Daykey";
        public const string Exe = "Daykey.exe";
        public const string UninstallExe = "Uninstall Daykey.exe";
        public const string Aumid = "app.dailies.planner";
        public static string Version = "0.0.0";
        public static long UnpackedBytes = 0;

        /// <summary>Tests point this at a scratch folder so they never touch the real Start menu, desktop or registry.</summary>
        public static readonly string Sandbox = Environment.GetEnvironmentVariable("DAILIES_SETUP_SANDBOX");
        static string Box(string sub, Environment.SpecialFolder real, params string[] rest)
        {
            string basePath = string.IsNullOrEmpty(Sandbox) ? Environment.GetFolderPath(real) : System.IO.Path.Combine(Sandbox, sub);
            return System.IO.Path.Combine(new[] { basePath }.Concat(rest).ToArray());
        }

        public static string RegKey
        {
            get { return @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + (string.IsNullOrEmpty(Sandbox) ? "Daykey" : "DaykeySandbox"); }
        }
        public static string DefaultDir
        {
            get { return Box("LocalAppData", Environment.SpecialFolder.LocalApplicationData, "Programs", AppName); }
        }
        public static string StartMenuLink
        {
            get { return Box("StartMenu", Environment.SpecialFolder.Programs, AppName + ".lnk"); }
        }
        public static string DesktopLink
        {
            get { return Box("Desktop", Environment.SpecialFolder.DesktopDirectory, AppName + ".lnk"); }
        }
        public static string DataDir
        {
            get { return Box("AppData", Environment.SpecialFolder.ApplicationData, AppName); }
        }

        /* Daykey was called Dailies. An install under that name is replaced; its data folder is kept and still used. */
        public const string FormerName = "Dailies";
        public const string FormerExe = "Dailies.exe";
        public static string FormerRegKey
        {
            get { return @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + (string.IsNullOrEmpty(Sandbox) ? "Dailies" : "DailiesSandbox"); }
        }
        public static string FormerDataDir
        {
            get { return Box("AppData", Environment.SpecialFolder.ApplicationData, "dailies"); }
        }
        public static string FormerStartMenuLink
        {
            get { return Box("StartMenu", Environment.SpecialFolder.Programs, FormerName + ".lnk"); }
        }
        public static string FormerDesktopLink
        {
            get { return Box("Desktop", Environment.SpecialFolder.DesktopDirectory, FormerName + ".lnk"); }
        }
        public static string FormerDir()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(FormerRegKey))
            {
                var v = k == null ? null : k.GetValue("InstallLocation") as string;
                return string.IsNullOrEmpty(v) || !File.Exists(System.IO.Path.Combine(v, FormerExe)) ? null : v.TrimEnd('\\');
            }
        }

        public static Stream Resource(string name)
        {
            return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        }
        public static bool HasPayload { get { return Assembly.GetExecutingAssembly().GetManifestResourceNames().Contains("payload.7z"); } }

        public static void LoadMeta()
        {
            using (var s = Resource("meta.txt"))
            {
                if (s == null) return;
                foreach (var line in new StreamReader(s).ReadToEnd().Split('\n'))
                {
                    var kv = line.Trim().Split(new[] { '=' }, 2);
                    if (kv.Length != 2) continue;
                    if (kv[0] == "version") Version = kv[1];
                    if (kv[0] == "size") long.TryParse(kv[1], out UnpackedBytes);
                }
            }
        }

        /// <summary>Where an earlier install of this installer put Daykey, if any.</summary>
        public static string InstalledDir()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RegKey))
            {
                var v = k == null ? null : k.GetValue("InstallLocation") as string;
                return string.IsNullOrEmpty(v) ? null : v;
            }
        }
        public static string InstalledVersion()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RegKey))
            {
                return k == null ? null : k.GetValue("DisplayVersion") as string;
            }
        }
    }

    /// <summary>A failure with words the person can act on.</summary>
    class Problem : Exception
    {
        public string Title;
        public string Body;
        public bool AppOpen;
        public bool Update;
        public Problem(string title, string body) : base(title) { Title = title; Body = body; }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Info.LoadMeta();
            // A folder that is some process's working directory can't be moved or deleted. Whoever
            // started this one may be sitting in the install folder, so step out of it.
            try { Environment.CurrentDirectory = System.IO.Path.GetTempPath(); } catch { }
            bool silent = args.Any(a => a == "/S" || a == "--silent");
            bool uninstall = !Info.HasPayload || args.Any(a => a == "--uninstall");

            if (uninstall && !args.Contains("--from-temp"))
            {
                // Run from a temporary copy, so the install folder (and this file) can be deleted.
                string self = Assembly.GetExecutingAssembly().Location;
                string dir = System.IO.Path.GetDirectoryName(self);
                string tmp = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "daykey-uninstall-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
                try
                {
                    File.Copy(self, tmp);
                    // The copy waits for this process to exit, so this file is free to delete.
                    Process.Start(new ProcessStartInfo(tmp, "--uninstall --parent " + Process.GetCurrentProcess().Id + " --from-temp \"" + dir.TrimEnd('\\') + "\"" + (silent ? " /S" : "")) { UseShellExecute = false });
                    return 0;
                }
                catch
                {
                    // Fall through and try from here; the folder may then stay behind with this one file.
                }
            }

            string targetArg = null;
            int waitPid = 0;
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (args[i] == "--from-temp") targetArg = args[i + 1];
                if (args[i] == "--wait-pid") int.TryParse(args[i + 1], out waitPid);
                int parent;
                if (args[i] == "--parent" && int.TryParse(args[i + 1], out parent))
                {
                    try { Process.GetProcessById(parent).WaitForExit(10000); } catch { }
                }
            }

            if (silent)
            {
                try
                {
                    if (uninstall) Engine.Uninstall(targetArg ?? Info.InstalledDir() ?? Info.DefaultDir, false, null);
                    else Engine.Install(Info.InstalledDir() ?? Info.DefaultDir, true, null, true).Commit();
                    return 0;
                }
                catch
                {
                    return 1;
                }
                finally
                {
                    if (uninstall && targetArg != null) Engine.DeleteSelfLater();
                }
            }

            var app = new Application();
            app.ShutdownMode = ShutdownMode.OnMainWindowClose;
            // Started by Daykey itself: replace the install without asking anything, then reopen it.
            bool update = !uninstall && args.Contains("--update") && Info.InstalledDir() != null;
            var ui = new SetupWindow(uninstall, targetArg, update, waitPid);
            app.Run(ui.Window);
            if (uninstall && targetArg != null) Engine.DeleteSelfLater();
            return ui.ExitCode;
        }
    }

    /* ------------------------------------------------------------------ */

    static class Engine
    {
        public delegate void Report(double progress, string step);

        static bool HasApp(string dir)
        {
            return File.Exists(System.IO.Path.Combine(dir, Info.Exe)) || File.Exists(System.IO.Path.Combine(dir, Info.FormerExe));
        }

        static List<Process> RunningFrom(string dir)
        {
            var list = new List<Process>();
            // The old app counts too: it would hold the same data open.
            var folders = new List<string> { dir };
            string former = Info.FormerDir();
            if (former != null) folders.Add(former);
            var roots = folders.Select(f => System.IO.Path.GetFullPath(f).TrimEnd('\\') + "\\").ToList();
            foreach (var p in Process.GetProcessesByName("Daykey").Concat(Process.GetProcessesByName("Dailies")))
            {
                try
                {
                    string path = p.MainModule.FileName;
                    if (roots.Any(r => path.StartsWith(r, StringComparison.OrdinalIgnoreCase))) list.Add(p);
                }
                catch
                {
                    // Another user's process or no access: not ours to close.
                }
            }
            return list;
        }

        public static bool IsAppOpen(string dir) { return RunningFrom(dir).Count > 0; }

        /// <summary>Ask the app to close; only force it when told to.</summary>
        public static void CloseApp(string dir, bool force)
        {
            Close(() => RunningFrom(dir), force);
        }

        static void Close(Func<List<Process>> find, bool force)
        {
            foreach (var p in find())
            {
                try { p.CloseMainWindow(); } catch { }
            }
            var until = DateTime.Now.AddSeconds(5);
            while (DateTime.Now < until && find().Count > 0) Thread.Sleep(200);
            if (!force) return;
            foreach (var p in find())
            {
                try { p.Kill(); p.WaitForExit(3000); } catch { }
            }
        }

        /// <summary>Close only what was started after a moment: the new version this installer opened itself.</summary>
        public static void CloseSince(string dir, DateTime since)
        {
            Close(() => RunningFrom(dir).Where(p =>
            {
                try { return p.StartTime >= since.AddSeconds(-1); }
                catch { return false; }
            }).ToList(), true);
        }

        public static TimeSpan Limit(int seconds)
        {
            int test;
            if (!string.IsNullOrEmpty(Info.Sandbox) && int.TryParse(Environment.GetEnvironmentVariable("DAILIES_UPDATE_TIMEOUT"), out test)) seconds = test;
            return TimeSpan.FromSeconds(seconds);
        }

        public static void WaitForExit(int pid, TimeSpan limit)
        {
            if (pid <= 0) return;
            try { Process.GetProcessById(pid).WaitForExit((int)limit.TotalMilliseconds); } catch { }
        }

        /// <summary>Open the new version and wait for it to say it started.</summary>
        public static bool Launch(string dir, TimeSpan limit, Pending pending)
        {
            string token = Guid.NewGuid().ToString("N");
            pending.Since = DateTime.Now;
            Process started;
            try
            {
                started = Process.Start(new ProcessStartInfo(System.IO.Path.Combine(dir, Info.Exe), "--update-token=" + token) { UseShellExecute = true, WorkingDirectory = dir });
            }
            catch
            {
                return false;
            }
            return WaitForStart(dir, token, started, limit);
        }

        static bool WaitForStart(string dir, string token, Process started, TimeSpan limit)
        {
            string marker = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "daykey-started-" + token);
            var until = DateTime.Now + limit;
            DateTime? gone = null;
            while (DateTime.Now < until)
            {
                if (File.Exists(marker)) break;
                // A second launch exits at once and leaves the first to answer, so only
                // silence from every copy counts as a failure.
                if ((started != null && !started.HasExited) || IsAppOpen(dir)) gone = null;
                else if (gone == null) gone = DateTime.Now;
                else if (DateTime.Now - gone.Value > TimeSpan.FromSeconds(3)) break;
                Thread.Sleep(200);
            }
            if (!File.Exists(marker)) return false;
            TryDelete(marker);
            return true;
        }

        /// <summary>
        /// Present from before the old folder is moved aside until the new one is confirmed.
        /// It holds the old version number. While it exists, ".previous" is the only copy known to work.
        /// </summary>
        public static string PendingMark(string dir) { return dir + ".pending"; }

        /// <summary>Power lost or the installer killed between the two moves: put the old version back.</summary>
        public static void Recover(string dir)
        {
            string old = dir + ".previous";
            if (Directory.Exists(dir) || !Directory.Exists(old) || !HasApp(old)) return;
            try { Directory.Move(old, dir); } catch { return; }
            Forget(dir);
        }

        /// <summary>A swap that was never confirmed is taken back. Throws when files are in use, so nothing is lost.</summary>
        public static void Settle(string dir)
        {
            Recover(dir);
            if (!File.Exists(PendingMark(dir))) return;
            string old = dir + ".previous";
            if (Directory.Exists(old) && HasApp(old))
            {
                string failed = dir + ".failed";
                TryForceDelete(failed);
                if (Directory.Exists(dir)) Move(dir, failed);
                Move(old, dir);
                TryForceDelete(failed);
            }
            Forget(dir);
        }

        /// <summary>The old version is back in place: say so in Apps, and drop the mark.</summary>
        static void Forget(string dir)
        {
            string mark = PendingMark(dir);
            if (!File.Exists(mark)) return;
            string version = File.ReadAllText(mark).Trim();
            using (var k = Registry.CurrentUser.OpenSubKey(Info.RegKey, true))
            {
                if (k != null && version.Length > 0) k.SetValue("DisplayVersion", version);
            }
            TryDelete(mark);
        }

        public static void TryForceDelete(string dir)
        {
            try { ForceDelete(dir); } catch { }
        }

        /// <summary>A just-closed app can hold its files for a moment, so give it a few seconds.</summary>
        public static void Move(string from, string to)
        {
            for (int attempt = 0; ; attempt++)
            {
                try { Directory.Move(from, to); return; }
                catch (IOException)
                {
                    if (attempt >= 20) throw new Problem("Close Daykey first", "Some of Daykey’s files are in use. Close Daykey, then try again.") { AppOpen = true };
                    Thread.Sleep(250);
                }
            }
        }

        /// <summary>Earlier builds used a standard Windows installer. Remove it quietly so there's one Dailies in Apps.</summary>
        static void RemoveLegacyInstall(Report report)
        {
            using (var root = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall"))
            {
                if (root == null) return;
                foreach (var name in root.GetSubKeyNames())
                {
                    if (name == "Dailies") continue;
                    using (var k = root.OpenSubKey(name))
                    {
                        if (k == null) continue;
                        string display = k.GetValue("DisplayName") as string ?? "";
                        string uninst = k.GetValue("UninstallString") as string ?? "";
                        string loc = k.GetValue("InstallLocation") as string ?? "";
                        if (!display.StartsWith("Dailies") || uninst.IndexOf("Uninstall Dailies.exe", StringComparison.OrdinalIgnoreCase) < 0) continue;
                        var m = Regex.Match(uninst, "^\"([^\"]+)\"");
                        string exe = m.Success ? m.Groups[1].Value : uninst.Split(new[] { " /" }, StringSplitOptions.None)[0];
                        if (!File.Exists(exe)) continue;
                        if (report != null) report(0.02, "Removing the previous version");
                        if (string.IsNullOrEmpty(loc)) loc = System.IO.Path.GetDirectoryName(exe);
                        CloseApp(loc, true);
                        // _?= keeps the old uninstaller in place so we can wait for it.
                        var p = Process.Start(new ProcessStartInfo(exe, "/S /currentuser _?=" + loc) { UseShellExecute = false, CreateNoWindow = true });
                        if (p != null) p.WaitForExit(120000);
                        try { File.Delete(exe); } catch { }
                        try { if (Directory.Exists(loc) && !Directory.EnumerateFileSystemEntries(loc).Any()) Directory.Delete(loc); } catch { }
                        try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + name, false); } catch { }
                    }
                }
            }
        }

        /// <summary>Remove an install made under the old name, once the new one is in place. Never fails the install.</summary>
        public static void RemoveFormerName(string newDir)
        {
            try
            {
                string former = Info.FormerDir();
                if (former != null)
                {
                    if (Shortcuts.PointsInto(Info.FormerStartMenuLink, former)) TryDelete(Info.FormerStartMenuLink);
                    if (Shortcuts.PointsInto(Info.FormerDesktopLink, former)) TryDelete(Info.FormerDesktopLink);
                    string a = System.IO.Path.GetFullPath(former).TrimEnd('\\') + "\\";
                    string b = System.IO.Path.GetFullPath(newDir).TrimEnd('\\') + "\\";
                    // Only a separate folder that really holds the old app is deleted.
                    if (!a.StartsWith(b, StringComparison.OrdinalIgnoreCase) && !b.StartsWith(a, StringComparison.OrdinalIgnoreCase)) ForceDelete(former);
                }
                Registry.CurrentUser.DeleteSubKeyTree(Info.FormerRegKey, false);
            }
            catch
            {
                // Something held on to the old folder. It stays, and can be deleted by hand.
            }
        }

        static void CopyStream(Stream from, string to, long total, Report report, double start, double span, string step)
        {
            using (var dst = File.Create(to))
            {
                var buf = new byte[1 << 20];
                long done = 0;
                int n;
                while ((n = from.Read(buf, 0, buf.Length)) > 0)
                {
                    dst.Write(buf, 0, n);
                    done += n;
                    if (report != null && total > 0) report(start + span * done / total, step);
                }
            }
        }

        static void ForceDelete(string dir)
        {
            if (!Directory.Exists(dir)) return;
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    foreach (var f in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                    {
                        try { File.SetAttributes(f, FileAttributes.Normal); } catch { }
                    }
                    Directory.Delete(dir, true);
                    return;
                }
                catch
                {
                    Thread.Sleep(300);
                }
            }
            Directory.Delete(dir, true);
        }

        public static Pending Install(string dir, bool desktop, Report report, bool silent)
        {
            dir = System.IO.Path.GetFullPath(dir).TrimEnd('\\');
            string parent = System.IO.Path.GetDirectoryName(dir);
            if (parent == null) throw new Problem("Choose a folder", "Daykey can’t go in the top of a drive. Choose a folder inside it.");
            Recover(dir);

            // An unconfirmed swap is Daykey's own folder, even if the power cut left it incomplete.
            if (Directory.Exists(dir) && File.Exists(PendingMark(dir)) && !IsAppOpen(dir)) Settle(dir);

            // Never move or delete a folder that holds someone else's files.
            if (Directory.Exists(dir) && !HasApp(dir) && Directory.EnumerateFileSystemEntries(dir).Any())
                throw new Problem("That folder isn’t empty", "It has other files in it, so Daykey won’t install there. Choose an empty folder, or use the one Daykey suggests.");

            long need = Info.UnpackedBytes + 120L * 1024 * 1024;
            try
            {
                var drive = new DriveInfo(System.IO.Path.GetPathRoot(dir));
                if (drive.IsReady && drive.AvailableFreeSpace < need)
                    throw new Problem("Not enough space", string.Format("Daykey needs {0} on drive {1}, and {2} is free. Free up some space, or choose another drive.", Mb(need), drive.Name.TrimEnd('\\'), Mb(drive.AvailableFreeSpace)));
            }
            catch (ArgumentException) { }

            if (IsAppOpen(dir))
            {
                if (silent) CloseApp(dir, true);
                else
                {
                    string open = Info.FormerDir() != null ? Info.FormerName : Info.AppName;
                    throw new Problem("Close " + open + " first", open + " is open. It needs to close so its files can be replaced. Your work is already saved.") { AppOpen = true };
                }
            }

            // The app may only just have been closed: ".previous" must never be replaced by an unconfirmed copy.
            Settle(dir);

            if (string.IsNullOrEmpty(Info.Sandbox)) RemoveLegacyInstall(report);

            string work = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "daykey-setup-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            Directory.CreateDirectory(work);
            string staging = dir + ".installing";
            string old = dir + ".previous";
            try
            {
                string archive = System.IO.Path.Combine(work, "payload.7z");
                string seven = System.IO.Path.Combine(work, "7za.exe");
                using (var s = Info.Resource("7za.exe")) CopyStream(s, seven, s.Length, null, 0, 0, null);
                using (var s = Info.Resource("payload.7z")) CopyStream(s, archive, s.Length, report, 0.03, 0.07, "Getting ready");

                if (Directory.Exists(staging)) ForceDelete(staging);
                Directory.CreateDirectory(parent);
                Extract(seven, archive, staging, report);

                if (report != null) report(0.93, "Adding shortcuts");
                using (var s = Info.Resource("uninstaller.exe"))
                {
                    if (s != null) CopyStream(s, System.IO.Path.Combine(staging, Info.UninstallExe), s.Length, null, 0, 0, null);
                }

                // Swap the new files in. The old folder is kept until the caller commits.
                var pending = new Pending(dir);
                if (Directory.Exists(dir))
                {
                    if (Directory.Exists(old)) ForceDelete(old);
                    File.WriteAllText(PendingMark(dir), Info.InstalledVersion() ?? "");
                    Move(dir, old);
                    pending.Replaced = true;
                }
                try
                {
                    Move(staging, dir);
                    Finish(dir, desktop);
                }
                catch
                {
                    pending.Rollback();
                    throw;
                }
                if (report != null) report(1, "Finishing");
                return pending;
            }
            catch (Problem) { throw; }
            catch (UnauthorizedAccessException)
            {
                throw new Problem("Windows blocked the install", "Daykey isn’t allowed to write to that folder. Choose a folder in your own user folder, like the one Daykey suggests.");
            }
            catch (IOException e)
            {
                if (IsDiskFull(e)) throw new Problem("Not enough space", "The drive filled up while Daykey was installing. Free up some space, then try again.");
                throw new Problem("Daykey couldn’t be installed", "Windows couldn’t write the files (" + e.Message.TrimEnd('.') + "). Close Daykey if it’s open, then try again.");
            }
            finally
            {
                try { ForceDelete(work); } catch { }
                try { if (Directory.Exists(staging)) ForceDelete(staging); } catch { }
            }
        }

        /// <summary>Shortcuts and the entry in Apps, once the files are in place.</summary>
        static void Finish(string dir, bool desktop)
        {
            string exe = System.IO.Path.Combine(dir, Info.Exe);
            Shortcuts.Create(Info.StartMenuLink, exe, dir);
            if (desktop) Shortcuts.Create(Info.DesktopLink, exe, dir);
            else if (Shortcuts.PointsInto(Info.DesktopLink, dir)) TryDelete(Info.DesktopLink);

            using (var k = Registry.CurrentUser.CreateSubKey(Info.RegKey))
            {
                k.SetValue("DisplayName", Info.AppName);
                k.SetValue("DisplayVersion", Info.Version);
                k.SetValue("Publisher", Info.AppName);
                k.SetValue("DisplayIcon", exe + ",0");
                k.SetValue("InstallLocation", dir);
                k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
                k.SetValue("UninstallString", "\"" + System.IO.Path.Combine(dir, Info.UninstallExe) + "\" --uninstall");
                k.SetValue("QuietUninstallString", "\"" + System.IO.Path.Combine(dir, Info.UninstallExe) + "\" --uninstall /S");
                k.SetValue("EstimatedSize", (int)(DirSize(dir) / 1024), RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        static bool IsDiskFull(IOException e)
        {
            int hr = Marshal.GetHRForException(e) & 0xFFFF;
            return hr == 112 || hr == 39;
        }

        static void Extract(string seven, string archive, string dest, Report report)
        {
            var psi = new ProcessStartInfo(seven, "x \"" + archive + "\" -o\"" + dest + "\" -y -bsp1 -bso0 -bse1")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                StandardOutputEncoding = Encoding.ASCII,
            };
            var p = Process.Start(psi);
            var sb = new StringBuilder();
            var lastErr = new StringBuilder();
            int c;
            while ((c = p.StandardOutput.Read()) >= 0)
            {
                char ch = (char)c;
                if (ch == '%')
                {
                    var m = Regex.Match(sb.ToString(), @"(\d{1,3})\s*$");
                    if (m.Success && report != null) report(0.10 + 0.82 * int.Parse(m.Groups[1].Value) / 100.0, "Unpacking files");
                    sb.Clear();
                }
                else if (ch == '\b' || ch == '\r' || ch == '\n') { if (sb.Length > 0) lastErr.Append(sb).Append(' '); sb.Clear(); }
                else sb.Append(ch);
                if (lastErr.Length > 2000) lastErr.Remove(0, 1000);
            }
            p.WaitForExit();
            if (p.ExitCode == 2 && lastErr.ToString().IndexOf("space", StringComparison.OrdinalIgnoreCase) >= 0)
                throw new Problem("Not enough space", "The drive filled up while Daykey was installing. Free up some space, then try again.");
            if (p.ExitCode != 0)
                throw new Problem("The installer looks damaged", "Some of Daykey’ files couldn’t be unpacked. Download the installer again, then run the new copy.");
        }

        public static void Uninstall(string dir, bool wipeData, Report report)
        {
            dir = System.IO.Path.GetFullPath(dir).TrimEnd('\\');
            if (IsAppOpen(dir))
            {
                if (report == null) CloseApp(dir, true);
                else throw new Problem("Close Daykey first", "Daykey is open. Close it so it can be removed. Your work is already saved.") { AppOpen = true };
            }
            if (report != null) report(0.1, "Removing shortcuts");
            if (Shortcuts.PointsInto(Info.StartMenuLink, dir)) TryDelete(Info.StartMenuLink);
            if (Shortcuts.PointsInto(Info.DesktopLink, dir)) TryDelete(Info.DesktopLink);

            if (report != null) report(0.3, "Removing files");
            // Only a folder that holds Daykey is ever deleted.
            if (Directory.Exists(dir) && (HasApp(dir) || File.Exists(System.IO.Path.Combine(dir, Info.UninstallExe))))
            {
                try { ForceDelete(dir); }
                catch (UnauthorizedAccessException) { throw new Problem("Some files stayed behind", "Windows didn’t allow every file to be removed. Restart your computer, then run the uninstaller again."); }
                catch (IOException) { throw new Problem("Some files are in use", "Close Daykey and anything showing its folder, then try again."); }
            }
            if (report != null) report(0.8, "Tidying up");
            try { Registry.CurrentUser.DeleteSubKeyTree(Info.RegKey, false); } catch { }
            if (wipeData)
            {
                try { ForceDelete(Info.DataDir); ForceDelete(Info.FormerDataDir); }
                catch { throw new Problem("Your data stayed behind", "Daykey is removed, but its data folder couldn’t be deleted. You can delete it yourself: " + Info.DataDir); }
            }
            if (report != null) report(1, "Finishing");
        }

        static void TryDelete(string file)
        {
            try { if (File.Exists(file)) File.Delete(file); } catch { }
        }

        static long DirSize(string dir)
        {
            long total = 0;
            foreach (var f in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
            {
                try { total += new FileInfo(f).Length; } catch { }
            }
            return total;
        }

        public static string Mb(long bytes)
        {
            double mb = bytes / 1048576.0;
            return mb >= 1024 ? string.Format("{0:0.0} GB", mb / 1024) : string.Format("{0:0} MB", Math.Ceiling(mb / 10) * 10);
        }

        /// <summary>The temporary uninstaller copy removes itself after it exits.</summary>
        public static void DeleteSelfLater()
        {
            try
            {
                string self = Assembly.GetExecutingAssembly().Location;
                Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & del /f /q \"" + self + "\"")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    WindowStyle = ProcessWindowStyle.Hidden,
                });
            }
            catch { }
        }
    }

    /// <summary>An install that can still be taken back until the new version has opened.</summary>
    class Pending
    {
        readonly string dir;
        readonly Dictionary<string, KeyValuePair<object, RegistryValueKind>> registry;
        public bool Replaced;
        public DateTime Since = DateTime.Now;

        public Pending(string dir)
        {
            this.dir = dir;
            using (var k = Registry.CurrentUser.OpenSubKey(Info.RegKey))
            {
                if (k != null) registry = k.GetValueNames().ToDictionary(n => n, n => new KeyValuePair<object, RegistryValueKind>(k.GetValue(n), k.GetValueKind(n)));
            }
        }

        public void Commit()
        {
            // The mark goes first: once confirmed, ".previous" is only leftovers.
            try { File.Delete(Engine.PendingMark(dir)); } catch { }
            Engine.TryForceDelete(dir + ".previous");
            Engine.TryForceDelete(dir + ".failed");
            Engine.RemoveFormerName(dir);
        }

        /// <summary>Put the previous version back. A first install has nothing to go back to.</summary>
        public void Rollback()
        {
            Engine.CloseSince(dir, Since);
            if (!Replaced) return;
            string failed = dir + ".failed";
            Engine.TryForceDelete(failed);
            // Moved aside rather than deleted: a folder that is in use stays whole.
            if (Directory.Exists(dir)) Engine.Move(dir, failed);
            try
            {
                Engine.Move(dir + ".previous", dir);
            }
            catch
            {
                if (!Directory.Exists(dir) && Directory.Exists(failed)) Engine.Move(failed, dir);
                throw;
            }
            Engine.TryForceDelete(failed);
            try { File.Delete(Engine.PendingMark(dir)); } catch { }
            if (registry == null) return;
            using (var k = Registry.CurrentUser.CreateSubKey(Info.RegKey))
            {
                foreach (var v in registry) k.SetValue(v.Key, v.Value.Key, v.Value.Value);
            }
        }
    }

    /* ---------- Shortcuts with the app's AppUserModelID, so notifications and pins line up ---------- */

    static class Shortcuts
    {
        [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
        class CShellLink { }

        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
        interface IShellLinkW
        {
            void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cch, IntPtr pfd, uint fFlags);
            void GetIDList(out IntPtr ppidl);
            void SetIDList(IntPtr pidl);
            void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cch);
            void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
            void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cch);
            void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
            void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cch);
            void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
            void GetHotkey(out short pwHotkey);
            void SetHotkey(short wHotkey);
            void GetShowCmd(out int piShowCmd);
            void SetShowCmd(int iShowCmd);
            void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cch, out int piIcon);
            void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
            void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
            void Resolve(IntPtr hwnd, uint fFlags);
            void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
        }

        [StructLayout(LayoutKind.Sequential, Pack = 4)]
        struct PropertyKey
        {
            public Guid fmtid;
            public uint pid;
        }

        [StructLayout(LayoutKind.Explicit)]
        struct PropVariant
        {
            [FieldOffset(0)] public ushort vt;
            [FieldOffset(8)] public IntPtr p;
            [FieldOffset(16)] public IntPtr pad;
        }

        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
        interface IPropertyStore
        {
            void GetCount(out uint cProps);
            void GetAt(uint iProp, out PropertyKey pkey);
            void GetValue(ref PropertyKey key, out PropVariant pv);
            void SetValue(ref PropertyKey key, ref PropVariant pv);
            void Commit();
        }

        public static void Create(string lnk, string target, string workDir)
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(lnk));
            var link = (IShellLinkW)new CShellLink();
            link.SetPath(target);
            link.SetWorkingDirectory(workDir);
            link.SetIconLocation(target, 0);
            link.SetDescription("Day planner for 3D, VFX and film artists");
            var store = (IPropertyStore)link;
            var key = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
            var pv = new PropVariant { vt = 31, p = Marshal.StringToCoTaskMemUni(Info.Aumid) };
            try
            {
                store.SetValue(ref key, ref pv);
                store.Commit();
            }
            finally
            {
                Marshal.FreeCoTaskMem(pv.p);
            }
            ((IPersistFile)link).Save(lnk, true);
            Marshal.ReleaseComObject(link);
        }

        public static bool PointsInto(string lnk, string dir)
        {
            if (!File.Exists(lnk)) return false;
            try
            {
                var link = (IShellLinkW)new CShellLink();
                ((IPersistFile)link).Load(lnk, 0);
                var sb = new StringBuilder(1024);
                link.GetPath(sb, sb.Capacity, IntPtr.Zero, 0);
                Marshal.ReleaseComObject(link);
                return sb.ToString().StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }
    }

    /* ---------- The modern Windows folder picker ---------- */

    static class FolderPicker
    {
        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
        class FileOpenDialogRcw { }

        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileDialog
        {
            [PreserveSig] int Show(IntPtr parent);
            void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
            void SetFileTypeIndex(uint iFileType);
            void GetFileTypeIndex(out uint piFileType);
            void Advise(IntPtr pfde, out uint pdwCookie);
            void Unadvise(uint dwCookie);
            void SetOptions(uint fos);
            void GetOptions(out uint pfos);
            void SetDefaultFolder(IShellItem psi);
            void SetFolder(IShellItem psi);
            void GetFolder(out IShellItem ppsi);
            void GetCurrentSelection(out IShellItem ppsi);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
            void GetResult(out IShellItem ppsi);
            void AddPlace(IShellItem psi, int fdap);
            void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);
            void Close(int hr);
            void SetClientGuid(ref Guid guid);
            void ClearClientData();
            void SetFilter(IntPtr pFilter);
        }

        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem
        {
            void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
            void GetParent(out IShellItem ppsi);
            void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
            void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);
            void Compare(IShellItem psi, uint hint, out int piOrder);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItem item);

        public static string Pick(IntPtr owner, string start)
        {
            var dlg = (IFileDialog)new FileOpenDialogRcw();
            dlg.SetOptions(0x20 | 0x40 | 0x800); // pick folders, file system only, path must exist
            dlg.SetTitle("Choose where to install Daykey");
            dlg.SetOkButtonLabel("Install here");
            try
            {
                string existing = start;
                while (!string.IsNullOrEmpty(existing) && !Directory.Exists(existing)) existing = System.IO.Path.GetDirectoryName(existing);
                if (!string.IsNullOrEmpty(existing))
                {
                    var iid = typeof(IShellItem).GUID;
                    IShellItem item;
                    SHCreateItemFromParsingName(existing, IntPtr.Zero, ref iid, out item);
                    dlg.SetFolder(item);
                }
            }
            catch { }
            if (dlg.Show(owner) != 0) return null;
            IShellItem result;
            dlg.GetResult(out result);
            string path;
            result.GetDisplayName(0x80058000, out path);
            return path;
        }
    }

    /* ---------- The window ---------- */

    class SetupWindow
    {
        public Window Window;
        readonly Grid root;
        readonly bool uninstall;
        readonly bool updating;
        int waitPid;
        public int ExitCode;
        string target;
        bool busy;
        bool desktopLink = true;
        bool wipe;
        readonly bool motion = SystemParameters.ClientAreaAnimation;
        FrameworkElement current;

        static readonly Color Accent = Color.FromRgb(0x7C, 0x8C, 0xFF);
        static readonly Brush AccentBrush = Freeze(new SolidColorBrush(Accent));
        static readonly Brush LineBrush = Freeze(new SolidColorBrush(Color.FromRgb(0x2C, 0x2F, 0x35)));
        static readonly Brush TickBrush = Freeze(new SolidColorBrush(Color.FromRgb(0x3A, 0x3D, 0x44)));
        static readonly Brush TickDoneBrush = Freeze(new SolidColorBrush(Color.FromRgb(0x5A, 0x65, 0xB8)));
        static readonly Brush BgBrush = Freeze(new SolidColorBrush(Color.FromRgb(0x14, 0x15, 0x18)));

        static Brush Freeze(Brush b) { b.Freeze(); return b; }

        T El<T>(string name) where T : class { return root.FindName(name) as T; }

        public SetupWindow(bool uninstall, string targetArg, bool updating, int waitPid)
        {
            this.uninstall = uninstall;
            this.updating = updating;
            this.waitPid = waitPid;
            ExitCode = updating ? 1 : 0;
            target = targetArg ?? Info.InstalledDir() ?? Info.DefaultDir;

            using (var s = Info.Resource("Window.xaml")) root = (Grid)XamlReader.Load(s);

            Window = new Window
            {
                Title = uninstall ? "Remove Daykey" : "Daykey Setup",
                Width = 600,
                Height = 420,
                ResizeMode = ResizeMode.NoResize,
                WindowStartupLocation = WindowStartupLocation.CenterScreen,
                Background = BgBrush,
                Content = root,
            };
            WindowChrome.SetWindowChrome(Window, new WindowChrome
            {
                CaptionHeight = 56,
                GlassFrameThickness = new Thickness(0, 0, 0, 1),
                ResizeBorderThickness = new Thickness(0),
                CornerRadius = new CornerRadius(0),
                UseAeroCaptionButtons = false,
            });
            using (var s = Info.Resource("icon.ico"))
            {
                if (s != null) Window.Icon = BitmapFrame.Create(s, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
            }
            Window.SourceInitialized += (o, e) => Dwm.Style(new WindowInteropHelper(Window).Handle);
            Window.Closing += (o, e) => { if (busy) e.Cancel = true; };
            Window.KeyDown += (o, e) => { if (e.Key == System.Windows.Input.Key.Escape && !busy) Window.Close(); };

            El<Button>("CloseBtn").Click += (o, e) => Window.Close();
            El<Button>("ChangeBtn").Click += (o, e) => ChangeFolder();
            El<Button>("InstallBtn").Click += (o, e) => StartInstall();
            El<Button>("DoneClose").Click += (o, e) => Window.Close();
            El<Button>("OpenBtn").Click += (o, e) => OpenApp();
            El<Button>("KeepBtn").Click += (o, e) => Window.Close();
            El<Button>("RemoveBtn").Click += (o, e) => StartUninstall();
            El<Canvas>("Ruler").SizeChanged += (o, e) => DrawRuler();
            var desk = El<CheckBox>("DesktopBox");
            desk.Checked += (o, e) => desktopLink = true;
            desk.Unchecked += (o, e) => desktopLink = false;
            var wipeBox = El<CheckBox>("WipeBox");
            wipeBox.Checked += (o, e) => { wipe = true; El<Button>("RemoveBtn").Content = "Remove app and data"; El<TextBlock>("WipeHelp").Text = "This can’t be undone. Connected apps will need to be set up again."; };
            wipeBox.Unchecked += (o, e) => { wipe = false; El<Button>("RemoveBtn").Content = "Remove"; El<TextBlock>("WipeHelp").Text = "Leave this off to keep everything for the next time you install Daykey."; };

            if (uninstall) Show("Confirm", false);
            else if (updating)
            {
                Show("Busy", false);
                Window.Loaded += (o, e) => StartUpdate();
            }
            else
            {
                string installed = Info.InstalledDir();
                string version = Info.InstalledVersion();
                if (installed != null && Directory.Exists(installed))
                {
                    bool same = version == Info.Version;
                    El<TextBlock>("WTitle").Text = same ? "Reinstall Daykey" : "Update Daykey";
                    El<TextBlock>("WLede").Text = same
                        ? string.Format("Daykey {0} is already installed. Reinstalling replaces the app’s files. Your tasks, notes and settings stay as they are.", Info.Version)
                        : string.Format("Daykey {0} replaces version {1}. Your tasks, notes and settings stay as they are.", Info.Version, version ?? "you have now");
                    El<Button>("InstallBtn").Content = same ? "Reinstall" : "Update";
                    El<StackPanel>("LocationPanel").Visibility = Visibility.Collapsed;
                    desk.IsChecked = File.Exists(Info.DesktopLink);
                }
                else if (Info.FormerDir() != null)
                {
                    El<TextBlock>("WTitle").Text = "Dailies is now Daykey";
                    El<TextBlock>("WLede").Text = "This replaces Dailies. Your tasks, notes and settings stay as they are.";
                    El<Button>("InstallBtn").Content = "Update";
                    desk.IsChecked = File.Exists(Info.FormerDesktopLink);
                }
                El<TextBlock>("SizeText").Text = Info.UnpackedBytes > 0 ? "Uses about " + Engine.Mb(Info.UnpackedBytes) : "";
                UpdatePath();
                Show("Welcome", false);
            }
        }

        void UpdatePath() { El<TextBlock>("PathText").Text = target; }

        void ChangeFolder()
        {
            string picked = FolderPicker.Pick(new WindowInteropHelper(Window).Handle, target);
            if (picked == null) return;
            // Daykey gets a folder of its own inside whatever was picked.
            if (!string.Equals(System.IO.Path.GetFileName(picked.TrimEnd('\\')), Info.AppName, StringComparison.OrdinalIgnoreCase))
                picked = System.IO.Path.Combine(picked, Info.AppName);
            target = picked;
            UpdatePath();
        }

        /* Screens change with a short rise-in; the old one leaves quickly. */
        void Show(string name, bool animate)
        {
            var next = El<FrameworkElement>(name);
            foreach (var n in new[] { "Welcome", "Busy", "Done", "Problem", "Confirm" })
            {
                var el = El<FrameworkElement>(n);
                if (el != next && el != current) el.Visibility = Visibility.Collapsed;
            }
            var prev = current;
            current = next;
            if (!animate || !motion || prev == null)
            {
                if (prev != null && prev != next) prev.Visibility = Visibility.Collapsed;
                next.Visibility = Visibility.Visible;
                next.Opacity = 1;
                return;
            }
            var outAnim = new DoubleAnimation(0, TimeSpan.FromMilliseconds(90)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn } };
            outAnim.Completed += (o, e) =>
            {
                if (prev != current) prev.Visibility = Visibility.Collapsed;
                prev.BeginAnimation(UIElement.OpacityProperty, null);
                prev.Opacity = 1;
                next.Visibility = Visibility.Visible;
                var tt = new TranslateTransform(0, 8);
                next.RenderTransform = tt;
                next.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220)) { EasingFunction = new QuinticEase { EasingMode = EasingMode.EaseOut } });
                tt.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(8, 0, TimeSpan.FromMilliseconds(260)) { EasingFunction = new QuinticEase { EasingMode = EasingMode.EaseOut } });
            };
            prev.BeginAnimation(UIElement.OpacityProperty, outAnim);
        }

        void SetBusy(bool b)
        {
            busy = b;
            El<Button>("CloseBtn").IsEnabled = !b;
        }

        /* ---------- Progress: a frame ruler, ticks every 2.5%, a keyframe as the playhead ---------- */

        double shown, wanted;
        bool ticking;
        readonly List<Rectangle> ticks = new List<Rectangle>();
        Rectangle fill;
        WPath playhead;

        void DrawRuler()
        {
            var c = El<Canvas>("Ruler");
            double w = c.ActualWidth;
            if (w <= 0) return;
            c.Children.Clear();
            ticks.Clear();
            for (int i = 0; i <= 40; i++)
            {
                bool major = i % 10 == 0;
                var t = new Rectangle { Width = 1, Height = major ? 9 : 5, Fill = TickBrush };
                Canvas.SetLeft(t, Math.Round(Math.Min(w - 1, w * i / 40.0)));
                Canvas.SetTop(t, major ? 6 : 10);
                c.Children.Add(t);
                ticks.Add(t);
            }
            var track = new Rectangle { Width = w, Height = 2, Fill = LineBrush, RadiusX = 1, RadiusY = 1 };
            Canvas.SetTop(track, 18);
            c.Children.Add(track);
            fill = new Rectangle { Width = 0, Height = 2, Fill = AccentBrush, RadiusX = 1, RadiusY = 1 };
            Canvas.SetTop(fill, 18);
            c.Children.Add(fill);
            playhead = new WPath
            {
                Data = Geometry.Parse("M0,-7 L7,0 L0,7 L-7,0 Z"),
                Fill = AccentBrush,
                Stroke = BgBrush,
                StrokeThickness = 2,
            };
            Canvas.SetTop(playhead, 19);
            c.Children.Add(playhead);
            Paint();
        }

        void Paint()
        {
            var c = El<Canvas>("Ruler");
            double w = c.ActualWidth;
            if (fill == null || w <= 0) return;
            double x = w * shown;
            fill.Width = Math.Max(0, x);
            Canvas.SetLeft(playhead, Math.Max(7, Math.Min(w - 7, x)));
            for (int i = 0; i < ticks.Count; i++) ticks[i].Fill = (i / 40.0) <= shown + 1e-6 ? TickDoneBrush : TickBrush;
            El<TextBlock>("PctText").Text = ((int)Math.Floor(shown * 100)).ToString() + "%";
        }

        void Progress(double p, string step)
        {
            Window.Dispatcher.BeginInvoke(new Action(() =>
            {
                wanted = Math.Max(wanted, Math.Min(1, p));
                if (step != null) El<TextBlock>("StepText").Text = step;
                if (!motion)
                {
                    shown = wanted;
                    Paint();
                    return;
                }
                if (!ticking)
                {
                    ticking = true;
                    CompositionTarget.Rendering += Tick;
                }
            }));
        }

        void Tick(object sender, EventArgs e)
        {
            // Ease toward the latest value: smooth, and it never runs backwards.
            shown += (wanted - shown) * 0.18;
            if (wanted - shown < 0.0015) shown = wanted;
            Paint();
            if (shown >= wanted)
            {
                CompositionTarget.Rendering -= Tick;
                ticking = false;
            }
        }

        void ResetProgress()
        {
            shown = wanted = 0;
            El<TextBlock>("StepText").Text = "Getting ready";
            Paint();
        }

        /* ---------- Install ---------- */

        async void StartInstall()
        {
            bool update = Info.InstalledDir() != null;
            El<TextBlock>("BTitle").Text = update ? "Updating Daykey" : "Installing Daykey";
            El<TextBlock>("BLede").Text = "This only takes a few seconds.";
            ResetProgress();
            Show("Busy", true);
            SetBusy(true);
            string dir = target;
            bool desk = desktopLink;
            Problem failed = null;
            try
            {
                await Task.Run(() => Engine.Install(dir, desk, Progress, false).Commit());
            }
            catch (Problem p) { failed = p; }
            catch (Exception e) { failed = new Problem("Daykey couldn’t be installed", "Something unexpected stopped the install (" + e.Message.TrimEnd('.') + "). Try again."); }
            SetBusy(false);
            if (failed != null)
            {
                ShowProblem(failed, StartInstall);
                return;
            }
            await Task.Delay(motion ? 350 : 0);
            El<TextBlock>("DTitle").Text = update ? "Daykey is up to date" : "Daykey is installed";
            El<TextBlock>("DLede").Text = desk ? "Find it in your Start menu and on your desktop." : "Find it in your Start menu.";
            El<Button>("OpenBtn").Visibility = Visibility.Visible;
            Show("Done", true);
            Celebrate();
        }

        void Celebrate()
        {
            var check = El<WPath>("DoneCheck");
            var scale = El<ScaleTransform>("DoneScale");
            if (!motion)
            {
                check.StrokeDashOffset = 0;
                return;
            }
            // The key lands with a little give, then the check draws in.
            check.StrokeDashOffset = 8;
            var land = new DoubleAnimationUsingKeyFrames { BeginTime = TimeSpan.FromMilliseconds(120) };
            land.KeyFrames.Add(new DiscreteDoubleKeyFrame(0.6, KeyTime.FromTimeSpan(TimeSpan.Zero)));
            land.KeyFrames.Add(new EasingDoubleKeyFrame(1.08, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(220)), new CubicEase { EasingMode = EasingMode.EaseOut }));
            land.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(360)), new CubicEase { EasingMode = EasingMode.EaseInOut }));
            scale.BeginAnimation(ScaleTransform.ScaleXProperty, land);
            scale.BeginAnimation(ScaleTransform.ScaleYProperty, land);
            check.BeginAnimation(Shape.StrokeDashOffsetProperty, new DoubleAnimation(8, 0, TimeSpan.FromMilliseconds(260))
            {
                BeginTime = TimeSpan.FromMilliseconds(380),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            });
        }

        void OpenApp()
        {
            try
            {
                string dir = Info.InstalledDir() ?? target;
                // Open the version that is known to work, if it can be put back now.
                try { if (!Engine.IsAppOpen(dir)) Engine.Settle(dir); } catch { }
                Process.Start(new ProcessStartInfo(System.IO.Path.Combine(dir, Info.Exe)) { UseShellExecute = true, WorkingDirectory = dir });
            }
            catch { }
            Window.Close();
        }

        /* ---------- Update, started from inside Daykey ---------- */

        async void StartUpdate()
        {
            El<TextBlock>("BTitle").Text = "Updating Daykey";
            El<TextBlock>("BLede").Text = "Daykey reopens when this is done.";
            ResetProgress();
            Show("Busy", current != null);
            SetBusy(true);
            El<TextBlock>("StepText").Text = "Waiting for Daykey to close";
            string dir = target;
            int pid = waitPid;
            waitPid = 0;
            await Task.Run(() => Engine.WaitForExit(pid, Engine.Limit(30)));
            if (Engine.IsAppOpen(dir))
            {
                UpdateFailed(new Problem("Close Daykey first", "Daykey is still open. It needs to close so its files can be replaced.") { AppOpen = true });
                return;
            }
            // Before reading the version, so a failure message names the one that really is there.
            // If it can't be done now, Install tries again and reports why.
            try { await Task.Run(() => Engine.Settle(dir)); } catch { }
            string from = Info.InstalledVersion() ?? "you had";

            bool desk = Shortcuts.PointsInto(Info.DesktopLink, dir);
            string back = "Daykey " + from + " is back as it was. ";
            Pending pending = null;
            Problem failed = null;
            try { pending = await Task.Run(() => Engine.Install(dir, desk, Progress, false)); }
            catch (Problem p) { failed = p.AppOpen ? p : new Problem("The update didn’t work", back + p.Body); }
            catch (Exception e) { failed = new Problem("The update didn’t work", back + e.Message.TrimEnd('.') + "."); }

            if (failed == null)
            {
                El<TextBlock>("StepText").Text = "Opening Daykey";
                if (await Task.Run(() => Engine.Launch(dir, Engine.Limit(60), pending)))
                {
                    await Task.Run(() => pending.Commit());
                    SetBusy(false);
                    El<TextBlock>("DTitle").Text = "Daykey is up to date";
                    El<TextBlock>("DLede").Text = "Daykey is open again.";
                    El<Button>("OpenBtn").Visibility = Visibility.Collapsed;
                    El<Button>("DoneClose").Visibility = Visibility.Collapsed;
                    Show("Done", true);
                    Celebrate();
                    ExitCode = 0;
                    Result("ok");
                    await Task.Delay(1500);
                    Window.Close();
                    return;
                }
                try
                {
                    await Task.Run(() => pending.Rollback());
                    failed = new Problem("The update didn’t work", back + "The new version didn’t open.");
                }
                catch (Exception)
                {
                    failed = new Problem("The update didn’t work", "The new version didn’t open, and the old one couldn’t be put back yet. Close Daykey, then try again.");
                }
            }
            UpdateFailed(failed);
        }

        void UpdateFailed(Problem p)
        {
            SetBusy(false);
            p.Update = true;
            Result("failed: " + p.Title + " | " + p.Body);
            ShowProblem(p, StartUpdate);
        }

        /// <summary>Tests read how an update ended.</summary>
        static void Result(string text)
        {
            if (!string.IsNullOrEmpty(Info.Sandbox)) File.WriteAllText(System.IO.Path.Combine(Info.Sandbox, "update-result.txt"), text);
        }

        /* ---------- Problems ---------- */

        void ShowProblem(Problem p, Action retry)
        {
            El<TextBlock>("PTitle").Text = p.Title;
            El<TextBlock>("PLede").Text = p.Body;
            var primary = El<Button>("PPrimary");
            var secondary = El<Button>("PSecondary");
            primary.Content = p.AppOpen ? "Close " + (Info.FormerDir() != null && !uninstall ? Info.FormerName : Info.AppName) + " and continue" : "Try again";
            secondary.Content = p.AppOpen ? "Cancel" : p.Update ? "Open Daykey" : uninstall ? "Keep Daykey" : "Close";
            RoutedEventHandler onPrimary = null;
            RoutedEventHandler onSecondary = null;
            onPrimary = async (o, e) =>
            {
                primary.Click -= onPrimary;
                secondary.Click -= onSecondary;
                if (p.AppOpen)
                {
                    primary.IsEnabled = false;
                    primary.Content = "Closing the app…";
                    string dir = target;
                    // During an update Daykey is only asked to close, never forced.
                    await Task.Run(() => Engine.CloseApp(dir, !updating));
                    primary.IsEnabled = true;
                }
                retry();
            };
            onSecondary = (o, e) =>
            {
                primary.Click -= onPrimary;
                secondary.Click -= onSecondary;
                if (p.Update && !p.AppOpen) OpenApp();
                else Window.Close();
            };
            primary.Click += onPrimary;
            secondary.Click += onSecondary;
            Show("Problem", true);
        }

        /* ---------- Uninstall ---------- */

        async void StartUninstall()
        {
            El<TextBlock>("BTitle").Text = "Removing Daykey";
            El<TextBlock>("BLede").Text = wipe ? "The app and your data are being removed." : "Your tasks, notes and settings are kept.";
            ResetProgress();
            Show("Busy", true);
            SetBusy(true);
            string dir = target;
            bool w = wipe;
            Problem failed = null;
            try
            {
                await Task.Run(() => Engine.Uninstall(dir, w, Progress));
            }
            catch (Problem p) { failed = p; }
            catch (Exception e) { failed = new Problem("Daykey couldn’t be removed", "Something unexpected stopped it (" + e.Message.TrimEnd('.') + "). Try again."); }
            SetBusy(false);
            if (failed != null)
            {
                ShowProblem(failed, StartUninstall);
                return;
            }
            await Task.Delay(motion ? 300 : 0);
            El<TextBlock>("DTitle").Text = "Daykey is removed";
            El<TextBlock>("DLede").Text = w
                ? "The app and your data are gone from this computer."
                : "Your tasks, notes and settings are kept, ready if you install Daykey again.";
            El<Button>("OpenBtn").Visibility = Visibility.Collapsed;
            El<Button>("DoneClose").Style = (Style)root.FindResource("Primary");
            Show("Done", true);
            Celebrate();
        }
    }

    /* ---------- Dark title bar, rounded corners and a quiet border on Windows 11 ---------- */

    static class Dwm
    {
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        public static void Style(IntPtr hwnd)
        {
            int dark = 1;
            DwmSetWindowAttribute(hwnd, 20, ref dark, 4);   // immersive dark mode
            int round = 2;
            DwmSetWindowAttribute(hwnd, 33, ref round, 4);  // rounded corners
            int border = 0x00352F2C;                         // #2C2F35 as COLORREF
            DwmSetWindowAttribute(hwnd, 34, ref border, 4);
        }
    }
}
