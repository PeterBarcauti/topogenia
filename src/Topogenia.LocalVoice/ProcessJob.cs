// ProcessJob.cs
// The Job object of Windows that holds the engines of the local voice: when the process of the host ends, even killed, Windows ends them with it.

using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Topogenia.LocalVoice;

/// <summary>
/// One Job object for the process, made at the first engine started and never closed by the code: its only handle is
/// held by this process, so that Windows closes it when the process ends, however it ends, and then ends every process
/// of the job (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`). An engine that fails without a handler ends without the box of
/// Windows (`JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION`). The job has no name: no other process can open it.
/// </summary>
internal static class ProcessJob
{
    private const int ExtendedLimitInformation = 9;

    private const uint DieOnUnhandledException = 0x00000400;

    private const uint KillOnJobClose = 0x00002000;

    private static readonly Lazy<nint> Job = new(Create);

    /// <summary>Puts <paramref name="process"/> in the job; false when Windows refuses, the caller then stops the process.</summary>
    public static bool Hold(SafeProcessHandle process)
    {
        ArgumentNullException.ThrowIfNull(process);
        return OperatingSystem.IsWindows() && Job.Value != 0 && NativeMethods.AssignProcessToJobObject(Job.Value, process);
    }

    private static nint Create()
    {
        var job = NativeMethods.CreateJobObjectW(0, 0);
        if (job == 0)
            return 0;
        var limits = new ExtendedLimits { Basic = new BasicLimits { LimitFlags = KillOnJobClose | DieOnUnhandledException } };
        if (NativeMethods.SetInformationJobObject(job, ExtendedLimitInformation, ref limits, (uint)Marshal.SizeOf<ExtendedLimits>()))
            return job;
        // A job without its limits holds nothing: its handle is closed, not left open for the life of the process.
        using (new SafeFileHandle(job, ownsHandle: true))
            return 0;
    }

    private static class NativeMethods
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern nint CreateJobObjectW(nint attributes, nint name);

        [DllImport("kernel32.dll", SetLastError = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetInformationJobObject(nint job, int informationClass, ref ExtendedLimits information, uint length);

        [DllImport("kernel32.dll", SetLastError = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool AssignProcessToJobObject(nint job, SafeProcessHandle process);
    }

    /// <summary>`JOBOBJECT_BASIC_LIMIT_INFORMATION` of Windows.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public nuint MinimumWorkingSetSize;
        public nuint MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public nuint Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    /// <summary>`IO_COUNTERS` of Windows.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    /// <summary>`JOBOBJECT_EXTENDED_LIMIT_INFORMATION` of Windows.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic;
        public IoCounters Io;
        public nuint ProcessMemoryLimit;
        public nuint JobMemoryLimit;
        public nuint PeakProcessMemoryUsed;
        public nuint PeakJobMemoryUsed;
    }
}
