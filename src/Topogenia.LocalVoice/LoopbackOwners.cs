// LoopbackOwners.cs
// The process that owns one end of a TCP connection of the loopback, as Windows knows it: what tells that the other end of a connection opened to an engine is that engine and no other program.

using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;

namespace Topogenia.LocalVoice;

/// <summary>
/// Windows keeps a row for each end of a TCP connection, with the process that owns it (`GetExtendedTcpTable`, IPv4,
/// the connections and their process). A port of the loopback proves nothing by itself: another program may have taken
/// it a moment before the engine, or listen on it beside the engine. The row of the end that received the connection
/// names the process that will read what is sent on it. Every failure is no owner: no such row, a row that no process
/// owns any more, a table that Windows does not give. No function here is given a path nor a name.
/// </summary>
internal static class LoopbackOwners
{
    private const int AddressFamilyInet = 2;
    private const int TcpTableOwnerPidConnections = 4;
    private const uint NoError = 0;
    private const uint InsufficientBuffer = 122;

    /// <summary>`MIB_TCPROW_OWNER_PID`: state, local address, local port, remote address, remote port, process, 4 bytes each.</summary>
    private const int RowSize = 24;

    private const int LocalEnd = 4;
    private const int RemoteEnd = 12;
    private const int OwningProcess = 20;

    /// <summary>The process that owns the end <paramref name="local"/> of the connection whose other end is <paramref name="remote"/>; null when none is known.</summary>
    public static int? ProcessOf(IPEndPoint local, IPEndPoint remote)
    {
        ArgumentNullException.ThrowIfNull(local);
        ArgumentNullException.ThrowIfNull(remote);
        if (!OperatingSystem.IsWindows() || local.AddressFamily != AddressFamily.InterNetwork || remote.AddressFamily != AddressFamily.InterNetwork
            || TcpTable() is not { } table)
            return null;
        var localAddress = local.Address.GetAddressBytes();
        var remoteAddress = remote.Address.GetAddressBytes();
        var rows = Math.Min(BinaryPrimitives.ReadUInt32LittleEndian(table), (uint)((table.Length - sizeof(uint)) / RowSize));
        for (var row = 0; row < rows; row++)
        {
            var at = sizeof(uint) + (row * RowSize);
            if (!IsEnd(table.AsSpan(at + LocalEnd, 8), localAddress, local.Port) || !IsEnd(table.AsSpan(at + RemoteEnd, 8), remoteAddress, remote.Port))
                continue;
            // A row in TIME_WAIT keeps the ends of a closed connection and belongs to no process (0).
            var process = BinaryPrimitives.ReadInt32LittleEndian(table.AsSpan(at + OwningProcess));
            if (process > 0)
                return process;
        }
        return null;
    }

    /// <summary>An end of a row: the address (4 bytes, network order), then the port (the first 2 bytes of the next 4, network order).</summary>
    private static bool IsEnd(ReadOnlySpan<byte> end, byte[] address, int port) =>
        end[..4].SequenceEqual(address) && BinaryPrimitives.ReadUInt16BigEndian(end[4..]) == port;

    /// <summary>The IPv4 connections of the computer and their process (`MIB_TCPTABLE_OWNER_PID`); null when Windows does not give them.</summary>
    private static byte[]? TcpTable()
    {
        byte[]? table = null;
        var size = 0;
        // The table may grow between the call that measures it and the one that fills it: some rows of room, a few tries.
        for (var attempt = 0; attempt < 4; attempt++)
        {
            var result = NativeMethods.GetExtendedTcpTable(table, ref size, false, AddressFamilyInet, TcpTableOwnerPidConnections, 0);
            if (result == NoError)
                return table;
            if (result != InsufficientBuffer)
                return null;
            table = new byte[size + (16 * RowSize)];
            size = table.Length;
        }
        return null;
    }

    private static class NativeMethods
    {
        [DllImport("iphlpapi.dll")]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        public static extern uint GetExtendedTcpTable([Out] byte[]? table, ref int size, [MarshalAs(UnmanagedType.Bool)] bool order, int addressFamily,
            int tableClass, int reserved);
    }
}
