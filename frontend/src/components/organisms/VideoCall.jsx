import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  Camera,
  PhoneOff,
  Maximize2,
  Minimize2,
  Download,
  IndianRupee,
  Clock,
  Wifi,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { generateInvoicePdf } from '../../utils/invoiceGenerator';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function formatTimer(totalSec) {
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function VideoCall({ isOpen, onClose, booking, onConsultationCompleted }) {
  const { role } = useAuth();
  const { socket } = useSocket();

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [statusLabel, setStatusLabel] = useState('Connecting room...');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [snapshots, setSnapshots] = useState([]);
  const [endingCall, setEndingCall] = useState(false);

  const bookingId = booking?._id;
  const isProvider = role === 'provider';
  const peerName = isProvider
    ? booking?.customer?.name || 'Customer'
    : booking?.provider?.name || 'Service Expert';

  const billingMode = booking?.billingMode || 'Fixed';
  const ratePerMin = Number(booking?.ratePerMinute || 15);
  const billedMinutes = Math.max(1, Math.ceil(Math.max(elapsedSeconds, 1) / 60));
  const liveFee =
    billingMode === 'Per_Minute'
      ? billedMinutes * ratePerMin
      : Number(booking?.totalPrice || 225);

  const cleanupMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  // Call Timer
  useEffect(() => {
    if (!isOpen) return undefined;
    setElapsedSeconds(0);
    setSnapshots([]);
    setPeerConnected(false);
    setIsSharingScreen(false);
    const id = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isOpen, bookingId]);

  // WebRTC + Socket.io Signaling Setup
  useEffect(() => {
    if (!isOpen || !bookingId || !socket) return undefined;

    let cancelled = false;
    setStatusLabel('Acquiring camera & microphone...');

    const createPeer = () => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current);
        });
      }

      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams?.[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
          setPeerConnected(true);
          setStatusLabel(`Connected with ${peerName}`);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:ice_candidate', {
            bookingId,
            candidate: event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setPeerConnected(true);
          setStatusLabel(`Connected with ${peerName}`);
        } else if (['disconnected', 'failed'].includes(pc.connectionState)) {
          setPeerConnected(false);
          setStatusLabel('Reconnecting peer...');
        }
      };

      return pc;
    };

    const startMediaAndJoin = async () => {
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
          setCamOn(true);
          setMicOn(true);
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            if (!cancelled) {
              localStreamRef.current = audioOnly;
              setCamOn(false);
              setMicOn(true);
            }
          } catch {
            setCamOn(false);
            setMicOn(false);
          }
        }
      }

      if (cancelled) return;
      createPeer();
      setStatusLabel(`Waiting for ${peerName} to join room...`);

      socket.emit('join_video_call', { bookingId }, (ack) => {
        if (ack && !ack.ok) {
          toast.error(ack.message || 'Could not join video room.');
        }
      });
    };

    const handlePeerJoined = async () => {
      try {
        const pc = pcRef.current || createPeer();
        setStatusLabel(`${peerName} joined — establishing P2P link...`);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:offer', { bookingId, offer });
      } catch {
        // Ignore transient signaling error
      }
    };

    const handleOffer = async ({ bookingId: incomingId, offer }) => {
      if (incomingId !== bookingId || !offer) return;
      try {
        const pc = pcRef.current || createPeer();
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', { bookingId, answer });
      } catch {
        // Ignore stale offer
      }
    };

    const handleAnswer = async ({ bookingId: incomingId, answer }) => {
      if (incomingId !== bookingId || !answer || !pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch {
        // Ignore duplicate answer
      }
    };

    const handleIceCandidate = async ({ bookingId: incomingId, candidate }) => {
      if (incomingId !== bookingId || !candidate || !pcRef.current) return;
      try {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore out-of-order ICE
      }
    };

    const handlePeerLeft = () => {
      setPeerConnected(false);
      setStatusLabel(`${peerName} left the room.`);
    };

    const handleRemoteEnded = () => {
      toast('Remote consultation ended by the other participant.');
      cleanupMedia();
      onClose?.();
    };

    socket.on('webrtc:peer_joined', handlePeerJoined);
    socket.on('webrtc:offer', handleOffer);
    socket.on('webrtc:answer', handleAnswer);
    socket.on('webrtc:ice_candidate', handleIceCandidate);
    socket.on('webrtc:peer_left', handlePeerLeft);
    socket.on('webrtc:call_ended', handleRemoteEnded);

    startMediaAndJoin();

    return () => {
      cancelled = true;
      socket.emit('leave_video_call', { bookingId });
      socket.off('webrtc:peer_joined', handlePeerJoined);
      socket.off('webrtc:offer', handleOffer);
      socket.off('webrtc:answer', handleAnswer);
      socket.off('webrtc:ice_candidate', handleIceCandidate);
      socket.off('webrtc:peer_left', handlePeerLeft);
      socket.off('webrtc:call_ended', handleRemoteEnded);
      cleanupMedia();
    };
  }, [isOpen, bookingId, socket, peerName, cleanupMedia, onClose]);

  if (!isOpen || !booking) return null;

  const toggleMic = () => {
    const audioTracks = localStreamRef.current?.getAudioTracks() || [];
    if (audioTracks.length === 0) {
      toast('Microphone unavailable on this device.');
      return;
    }
    const next = !micOn;
    audioTracks.forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
  };

  const toggleCamera = () => {
    const videoTracks = localStreamRef.current?.getVideoTracks() || [];
    if (videoTracks.length === 0) {
      toast('Camera unavailable on this device.');
      return;
    }
    const next = !camOn;
    videoTracks.forEach((t) => {
      t.enabled = next;
    });
    setCamOn(next);
  };

  const toggleScreenShare = async () => {
    if (isSharingScreen) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      const camTrack = localStreamRef.current?.getVideoTracks()?.[0];
      const sender = pcRef.current?.getSenders()?.find((s) => s.track?.kind === 'video');
      if (sender && camTrack) {
        await sender.replaceTrack(camTrack).catch(() => {});
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setIsSharingScreen(false);
      toast('Stopped screen sharing.');
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = screenStream;
      const screenTrack = screenStream.getVideoTracks()[0];

      const sender = pcRef.current?.getSenders()?.find((s) => s.track?.kind === 'video');
      if (sender && screenTrack) {
        await sender.replaceTrack(screenTrack);
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = screenStream;
      }
      setIsSharingScreen(true);
      toast.success('Screen sharing active!');

      screenTrack.onended = () => {
        setIsSharingScreen(false);
        const camTrack = localStreamRef.current?.getVideoTracks()?.[0];
        if (sender && camTrack) {
          sender.replaceTrack(camTrack).catch(() => {});
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      };
    } catch {
      toast.error('Screen share cancelled.');
    }
  };

  const handleCaptureSnapshot = () => {
    const sourceEl =
      remoteVideoRef.current?.srcObject
        ? remoteVideoRef.current
        : localVideoRef.current;

    const canvas = document.createElement('canvas');
    const vw = sourceEl?.videoWidth || 640;
    const vh = sourceEl?.videoHeight || 360;
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext('2d');

    if (sourceEl && sourceEl.readyState >= 2) {
      ctx.drawImage(sourceEl, 0, 0, vw, vh);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, vw, vh);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`SkillBridge Consultation Snapshot (${formatTimer(elapsedSeconds)})`, 24, vh / 2);
    }

    const url = canvas.toDataURL('image/png');
    setSnapshots((prev) => [
      { id: Date.now(), url, timestamp: formatTimer(elapsedSeconds) },
      ...prev.slice(0, 3),
    ]);
    toast.success('High-res snapshot captured!');
  };

  const handleEndCallAndBill = async () => {
    setEndingCall(true);
    try {
      const durationSec = Math.max(1, elapsedSeconds);
      socket?.emit('webrtc:call_ended', { bookingId, durationSeconds: durationSec });
      socket?.emit('leave_video_call', { bookingId });
      cleanupMedia();

      const { data } = await api.post(`/bookings/complete-consultation/${bookingId}`, {
        durationSeconds: durationSec,
      });

      toast.success(data.message || 'Remote consultation completed!');
      if (data.booking) {
        onConsultationCompleted?.(data.booking);
        try {
          const fileName = generateInvoicePdf(data.booking);
          toast.success(`Consultation Invoice generated: ${fileName}`);
        } catch {
          // Non-fatal if popup blocked
        }
      }
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not finalize consultation.');
      onClose?.();
    } finally {
      setEndingCall(false);
    }
  };

  return (
    <div
      data-testid="webrtc-video-modal"
      className={`fixed z-50 flex flex-col bg-slate-950 text-white border border-indigo-500/40 shadow-2xl overflow-hidden transition-all ${
        isFullscreen
          ? 'inset-0 rounded-none'
          : 'bottom-4 right-4 left-4 sm:left-auto sm:w-[680px] rounded-2xl max-h-[90vh]'
      }`}
    >
      {/* Top Bar */}
      <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
            <Video className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">
              Remote Consultation • {peerName}
            </p>
            <p className="text-[11px] text-slate-300 flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Wifi className={`w-3 h-3 ${peerConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
                {statusLabel}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-800 text-emerald-300 border border-slate-700">
            <Clock className="w-3.5 h-3.5" />
            {formatTimer(elapsedSeconds)}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-950 text-indigo-200 border border-indigo-700/60">
            <IndianRupee className="w-3.5 h-3.5" />
            {billingMode === 'Per_Minute' ? `₹${liveFee} (₹${ratePerMin}/min)` : `₹${liveFee} Fixed`}
          </span>
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Video Streams Area */}
      <div
        className={`relative bg-slate-900 flex items-center justify-center p-3 ${
          isFullscreen ? 'flex-1' : 'h-72 sm:h-80'
        }`}
      >
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="w-full h-full object-cover rounded-2xl bg-slate-950 border border-slate-800"
        />
        {!peerConnected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-400/40 flex items-center justify-center mb-2">
              <Video className="w-7 h-7 text-indigo-300" />
            </div>
            <p className="text-sm font-semibold text-slate-200">
              Meeting Room: #{String(bookingId).slice(-6).toUpperCase()}
            </p>
            <p className="text-xs text-slate-400 mt-1">{statusLabel}</p>
          </div>
        )}

        {/* Picture-in-Picture Local Video Preview */}
        <div className="absolute bottom-5 right-5 w-32 sm:w-40 h-24 sm:h-28 rounded-xl overflow-hidden border-2 border-indigo-500/80 shadow-lg bg-slate-950">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-1 left-1.5 text-[10px] font-semibold bg-slate-950/80 px-1.5 py-0.5 rounded text-slate-200">
            {isSharingScreen ? 'Sharing Screen' : 'You'}
          </span>
        </div>
      </div>

      {/* Provider Snapshot Strip */}
      {snapshots.length > 0 && (
        <div className="px-4 py-2 bg-slate-900/90 border-t border-slate-800 flex items-center gap-3 overflow-x-auto">
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">
            Snapshots ({snapshots.length}):
          </span>
          {snapshots.map((snap) => (
            <a
              key={snap.id}
              href={snap.url}
              download={`SkillBridge-Snapshot-${snap.timestamp.replace(':', '-')}.png`}
              className="group relative shrink-0 rounded-lg overflow-hidden border border-slate-700 hover:border-indigo-400"
              title="Download Snapshot"
            >
              <img src={snap.url} alt="Video snapshot" className="w-16 h-10 object-cover" />
              <span className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Download className="w-3.5 h-3.5 text-white" />
              </span>
            </a>
          ))}
        </div>
      )}

      {/* Controls Bar */}
      <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={toggleMic}
          data-testid="webrtc-mic-btn"
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
            micOn
              ? 'bg-slate-800 hover:bg-slate-700 text-white'
              : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          {micOn ? 'Mic On' : 'Mic Muted'}
        </button>

        <button
          type="button"
          onClick={toggleCamera}
          data-testid="webrtc-cam-btn"
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
            camOn
              ? 'bg-slate-800 hover:bg-slate-700 text-white'
              : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          {camOn ? 'Cam On' : 'Cam Off'}
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          data-testid="webrtc-screen-btn"
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
            isSharingScreen
              ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
        >
          <MonitorUp className="w-4 h-4" />
          {isSharingScreen ? 'Stop Share' : 'Share Screen'}
        </button>

        <button
          type="button"
          onClick={handleCaptureSnapshot}
          data-testid="webrtc-snapshot-btn"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition"
        >
          <Camera className="w-4 h-4" />
          Snapshot
        </button>

        <button
          type="button"
          onClick={handleEndCallAndBill}
          disabled={endingCall}
          data-testid="webrtc-end-btn"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
        >
          <PhoneOff className="w-4 h-4" />
          {endingCall ? 'Generating Invoice...' : 'End Call & Invoice'}
        </button>
      </div>
    </div>
  );
}
