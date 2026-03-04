# PLAN.md — WebRTC 화상회의 시스템 구현 계획

> **작성일**: 2026-03-02
> **기술스택**: Next.js 15, React 19, Zustand 5, TypeScript 5, Tailwind CSS 4, Socket.io 4
> **방법론**: TDD — 테스트 먼저, 구현 후 검증
> **토폴로지**: Mesh P2P (권장 4인, 상한 8인)
> **인프라**: 완전 로컬 자체 운영 (외부 서비스 의존 없음)
> **하드웨어**: MacBook Pro, 48GB RAM

---

## 핵심 개발 원칙

```
┌─────────────────────────────────────────────────────────┐
│         PART 1: 인프라 & 백엔드                          │
│   (완전히 검증된 후에만 PART 2 진입 허용)                 │
├─────────────────────────────────────────────────────────┤
│         PART 2: 프론트엔드                               │
│   (백엔드가 견고하게 작동함이 증명된 상태에서 시작)         │
└─────────────────────────────────────────────────────────┘
```

**인프라가 불완전한 상태에서 프론트엔드를 작성하면, 나중에 인프라를 수정할 때 프론트엔드 코드를 전부 다시 봐야 한다. 순서를 지킨다.**

---

## 1. 아키텍처 결정사항 (ADR)

| 항목 | 결정 | 근거 |
|------|------|------|
| WebRTC 토폴로지 | **Mesh P2P** | 학습 + 소규모. 4인 이상 → SFU 업그레이드 경로 문서화 |
| STUN + TURN | **로컬 coturn (Homebrew)** | 외부 서비스 의존 없음. 항상 STUN+TURN 포함 |
| SSL/TLS (로컬) | **mkcert** | 자체 CA 생성, 모바일 설치 가능 |
| SSL/TLS (외부) | **DuckDNS + Let's Encrypt** | 공인 인증서, 모바일 별도 설치 불필요 |
| 역방향 프록시 | **Nginx (Homebrew)** | HTTPS 단일 진입점, WSS 프록시 |
| 시그널링 서버 | **별도 Node.js (포트 4000)** | Next.js API Route는 Stateless — WebSocket 불가 |
| 비디오 기본 해상도 | **1080p** | GPU 하드웨어 인코딩 + VBR |
| 비디오 코덱 | **H.264 우선** | GPU 하드웨어 인코더 유도 |
| 대역폭 적응 | **VBR + `maintain-resolution`** | 해상도 유지, 품질/fps 저하로 적응 |
| ICE 서버 | **항상 STUN + TURN 포함** | 시나리오 분기 없음. WebRTC가 최적 경로 자동 선택 |
| 테스트 러너 | **Vitest + Playwright** | Next.js 15 공식 권장 |
| 상태관리 | **Zustand 5 + immer** | 경량, RTCPeerConnection은 ref 분리 |
| CSS | **Tailwind CSS 4** | CSS-first (`@theme`), config 파일 불필요 |
| 모노레포 | **pnpm workspaces** | 타입 공유, 단일 lockfile |

---

## 2. 전체 로컬 인프라 스택

### 완성 상태 아키텍처

```
외부 디바이스 (모바일 LTE / Windows)
         │ HTTPS/WSS (443)
         ▼
┌─────────────────────────────────────────┐
│  MacBook Pro (48GB RAM)                 │
│                                         │
│  Nginx (포트 443)  ─→ Next.js (3000)   │
│        │            ─→ Signaling (4000) │
│        │                                │
│  coturn (포트 3478)  STUN + TURN        │
└─────────────────────────────────────────┘
         │ 포트포워딩
         ▼
    가정용 라우터 (공인 IP)
```

### 서비스별 역할

| 서비스 | 포트 | 역할 |
|--------|------|------|
| Nginx | 443/TCP, 80/TCP | HTTPS/WSS 단일 진입점, SSL 종료 |
| Next.js | 3000/TCP (내부) | 프론트엔드 앱 |
| Signaling Server | 4000/TCP (내부) | Socket.io WebRTC 시그널링 |
| coturn | 3478/UDP+TCP | STUN 조회 + TURN 미디어 릴레이 |
| coturn relay | 49152-65535/UDP | TURN 미디어 릴레이 포트 |

> **참고: TURNS (TURN over TLS, 포트 443)**
> 일부 제한적 네트워크(기업 방화벽, 일부 LTE)에서 UDP 3478이 차단될 수 있음.
> 이 경우 TURNS (포트 443 TLS)가 필요하나, 학습 프로젝트 범위에서는 선택사항.
> 외부 디바이스 검증(Phase 7)에서 TURN 연결 실패 시 TURNS 설정을 고려할 것.

### HTTPS가 필수인 이유

`getUserMedia()`는 **Secure Context** 에서만 동작합니다 (MDN 공식 문서).
- `localhost` / `127.0.0.1` → HTTP 허용 (개발 초기)
- 그 외 모든 URL → **HTTPS 필수**. 없으면 `navigator.mediaDevices === undefined`

외부 디바이스(모바일 LTE)가 Mac에 접속할 때 반드시 HTTPS가 필요합니다.

### 네트워크 단계별 HTTPS 전략

| 단계 | 접속 범위 | HTTPS 방법 | 설명 |
|------|----------|-----------|------|
| 개발 초기 | 같은 Mac | HTTP localhost | HTTPS 불필요 |
| 개발 중기 | 같은 WiFi LAN | **mkcert** | 자체 CA, 로컬 기기에 설치 |
| 개발 후기 | 외부 인터넷 (LTE) | **DuckDNS + Let's Encrypt** | 공인 인증서, 설치 불필요 |

---

## 3. 프로젝트 구조

```
simple_meet/
├── package.json                      # pnpm workspace root
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── .env.example                      # 환경변수 템플릿
├── .env.infra                        # DuckDNS 토큰 등 인프라 설정 (gitignore)
├── .gitignore
├── PLAN.md
│
├── scripts/
│   ├── start-coturn.sh               # coturn 시작 (공인IP + LAN IP 자동감지)
│   ├── start-nginx.sh                # Nginx 설정 검증 + 시작
│   ├── setup-mkcert.sh               # mkcert 인증서 생성 (infra/certs/에 출력)
│   ├── setup-letsencrypt.sh          # DuckDNS + Let's Encrypt 비대화형 발급
│   ├── validate-infra.sh             # 인프라 검증 게이트 (검증 1~7 자동화)
│   ├── validate-webrtc-stack.ts      # 검증 7: Playwright P2P 연결 테스트
│   └── dev.sh                        # 전체 스택 단일 명령 시작
│
├── packages/
│   └── shared/                       # @meet/shared (tsup → ESM/CJS)
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts              # barrel export
│           ├── types/
│           │   ├── socket.types.ts   # ClientToServerEvents, ServerToClientEvents
│           │   ├── room.types.ts     # Participant (isPolite 포함)
│           │   └── webrtc.types.ts   # WebRTC 관련 공유 상수/타입 (브라우저 전용 타입 제외)
│           ├── errors.ts             # MeetErrorCode enum
│           ├── constants.ts          # MAX_PARTICIPANTS, 비트레이트, TTL 등
│           ├── validation.ts         # Zod 스키마 (roomCode, displayName, joinData)
│           └── utils.ts              # generateRoomCode()
│
├── apps/
│   ├── web/                          # @meet/web — Next.js 15 (App Router)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── next.config.ts
│   │   ├── vitest.config.ts
│   │   ├── playwright.config.ts
│   │   └── src/
│   │       ├── app/
│   │       │   ├── layout.tsx
│   │       │   ├── page.tsx                      # 홈: 방 코드 입력 + 새 회의 생성
│   │       │   ├── room/[roomId]/page.tsx         # 방: Server→Client 위임
│   │       │   └── globals.css                    # @import "tailwindcss"; @theme {}
│   │       ├── components/
│   │       │   ├── room/
│   │       │   │   ├── RoomPage.tsx               # 상태 머신 (preview/connected/error)
│   │       │   │   ├── VideoGrid.tsx              # 참가자 수 기반 CSS Grid
│   │       │   │   ├── VideoTile.tsx              # srcObject + playsInline (iOS)
│   │       │   │   ├── LocalVideo.tsx             # scaleX(-1) 미러링
│   │       │   │   ├── ControlBar.tsx
│   │       │   │   ├── ChatPanel.tsx
│   │       │   │   └── ParticipantList.tsx
│   │       │   ├── join/
│   │       │   │   ├── JoinForm.tsx               # getUserMedia는 클릭 핸들러에서만
│   │       │   │   └── DevicePreview.tsx
│   │       │   ├── error/
│   │       │   │   ├── PermissionsDenied.tsx
│   │       │   │   ├── RoomFull.tsx
│   │       │   │   └── ConnectionFailed.tsx
│   │       │   └── ui/
│   │       │       ├── Button.tsx
│   │       │       ├── IconButton.tsx
│   │       │       ├── Avatar.tsx
│   │       │       └── ConnectionIndicator.tsx
│   │       ├── hooks/
│   │       │   ├── useSocket.ts                   # 연결 + 재연결 + 재입장
│   │       │   ├── useLocalMedia.ts               # getUserMedia (1080p)
│   │       │   ├── usePeerConnection.ts           # Perfect Negotiation + ICE 버퍼
│   │       │   ├── useWebRTC.ts                   # 전체 오케스트레이션
│   │       │   ├── useSignaling.ts                # Socket ↔ WebRTC 브릿지
│   │       │   ├── useScreenShare.ts              # replaceTrack 흐름
│   │       │   └── useConnectionStats.ts          # 연결 품질 (선택)
│   │       ├── stores/
│   │       │   ├── roomStore.ts                   # 방 + 피어 + 연결 상태
│   │       │   ├── mediaStore.ts                  # 로컬 미디어 + 디바이스
│   │       │   └── chatStore.ts                   # 메시지 + 미읽음
│   │       ├── types/
│   │       │   └── peerConnection.ts              # PeerConnectionRef (브라우저 전용, shared 아님)
│   │       └── lib/
│   │           ├── socket.ts                      # SSR 안전 싱글턴
│   │           ├── webrtc.ts                      # PC 팩토리 + H.264 우선
│   │           └── streamRegistry.ts              # MediaStream 레지스트리 (Zustand 외부)
│   │
│   └── signaling-server/              # @meet/signaling-server
│       ├── package.json
│       ├── tsconfig.json
│       ├── vitest.config.ts
│       └── src/
│           ├── index.ts                           # HTTP + Socket.io + health + shutdown
│           ├── socket/
│           │   ├── index.ts                       # attachHandlers(io, roomManager)
│           │   ├── handlers/
│           │   │   ├── roomHandlers.ts            # join/leave + iceServers 전달
│           │   │   ├── webrtcHandlers.ts          # 순수 릴레이 (SDP 무수정)
│           │   │   ├── mediaHandlers.ts           # toggle 브로드캐스트
│           │   │   └── chatHandlers.ts            # 메시지 + 레이트리밋
│           │   └── middleware/
│           │       ├── auth.ts                    # displayName 검증 (연결 단계)
│           │       ├── rateLimit.ts               # 이벤트별 레이트리밋
│           │       └── validation.ts              # Zod 이벤트 데이터 검증 유틸
│           ├── rooms/
│           │   └── RoomManager.ts                 # 핵심 TDD 대상 (순수 클래스)
│           └── utils/
│               ├── turnCredentials.ts             # HMAC-SHA1 (room:joined에서 사용)
│               └── logger.ts                      # console.log 래퍼
│
└── infra/
    ├── certs/                         # mkcert 인증서 출력 디렉토리 (gitignore)
    ├── nginx/
    │   ├── nginx.conf                 # Nginx 메인 설정 (worker, http block)
    │   └── sites/
    │       ├── local.conf             # mkcert 기반 로컬 HTTPS
    │       └── external.conf          # Let's Encrypt 기반 외부 HTTPS
    └── coturn/
        └── turnserver.conf            # 참조용 (실행은 스크립트가 CLI 플래그로)
```

---

## PART 1: 인프라 & 백엔드

> **이 파트가 완전히 통과되기 전에는 PART 2(프론트엔드)를 시작하지 않는다.**

---

### Phase 0: 로컬 환경 세팅

**목표**: 모든 네이티브 도구 설치 및 동작 확인.

```bash
# 필수 도구 설치
brew install coturn nginx mkcert nss node pnpm certbot
pip3 install certbot-dns-duckdns   # DuckDNS DNS-01 인증 플러그인 (외부 HTTPS 단계에서 필요)

# ★ 스크립트 실행 권한 부여 (Phase 3 이후 스크립트 실행 전 필수)
chmod +x scripts/*.sh

# 버전 확인
turnserver --version    # 4.9.x
nginx -v               # 1.27.x
mkcert --version       # 1.4.x
node --version         # 20.x
pnpm --version         # 9.x
```

**검증**:
```bash
which turnutils_stunclient  # coturn 유틸리티 경로 확인
which turnutils_uclient
nginx -t                    # nginx 설정 문법 검증
```

---

### Phase 1: 공유 타입 계약 정의

**목표**: 서버와 클라이언트 간의 모든 계약을 코드로 먼저 정의.
타입이 확정되지 않으면 서버 핸들러도, 클라이언트 훅도 올바르게 작성 불가.

#### 1-A. shared 패키지 빌드 설정

shared 패키지는 **tsup**으로 빌드하여 ESM/CJS 동시 출력한다.
signaling-server(Node.js CJS)와 web(Next.js ESM) 양쪽에서 소비 가능해야 하기 때문이다.

```jsonc
// packages/shared/package.json
{
  "name": "@meet/shared",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.cjs",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.cjs",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsup src/index.ts --format esm,cjs --dts",
    "dev": "tsup src/index.ts --format esm,cjs --dts --watch",
    "test": "vitest run"
  },
  "devDependencies": {
    "tsup": "^8.0.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0"
  },
  "dependencies": {
    "zod": "^3.23.0"
  }
}
```

```yaml
# pnpm-workspace.yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

```jsonc
// 루트 package.json
{
  "private": true,
  "scripts": {
    "dev": "bash scripts/dev.sh",
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "lint": "pnpm -r lint"
  },
  "devDependencies": {
    "typescript": "^5.5.0"
  }
}
```

#### 1-B. 테스트 우선

```typescript
// packages/shared/__tests__/contracts.test.ts
it('MeetErrorCode enum contains all required error codes')
it('Zod schema: 6-char uppercase roomCode is valid')
it('Zod schema: roomCode with lowercase is invalid')
it('Zod schema: roomCode with 5 chars is invalid')
it('Zod schema: displayName empty string is rejected')
it('Zod schema: displayName over 50 chars is rejected')
it('Zod schema: chatMessage over 500 chars is rejected')
it('socket event type definitions compile without errors')
it('constants: MAX_PARTICIPANTS equals 8')
it('generateRoomCode returns ABC-D23 format (3-hyphen-3, CHARSET only)')
it('generateRoomCode produces unique codes across 1000 iterations')
```

#### 1-C. 구현 체크리스트

- [x] pnpm workspace 초기화 (`pnpm-workspace.yaml`)
- [x] `tsconfig.base.json` (strict, ESNext target, paths alias)
- [x] `packages/shared/package.json` + tsup 설정
- [x] `packages/shared/src/types/socket.types.ts`
- [x] `packages/shared/src/types/room.types.ts`
- [x] `packages/shared/src/types/webrtc.types.ts` (ICE_RESTART_MAX 등 WebRTC 상수 re-export, 브라우저 전용 타입 제외)
- [x] `packages/shared/src/errors.ts`
- [x] `packages/shared/src/constants.ts`
- [x] `packages/shared/src/validation.ts` (Zod)
- [x] `packages/shared/src/utils.ts` (roomCode 생성 함수)
- [x] `packages/shared/src/index.ts` (barrel export)
- [x] Vitest 설정 + 테스트 통과 확인
- [x] `pnpm build` 로 ESM/CJS 출력 확인

### 핵심 타입 정의

```typescript
// === socket.types.ts — 서버/클라이언트 계약 ===

// 방 생성 정책: 암묵적 자동 생성 (Implicit Room Creation)
// room:join 시 roomId가 존재하지 않으면 서버가 자동으로 방을 생성한다.
// 별도 room:create 이벤트는 두지 않는다.
// 이유: 불필요한 상태 관리(방 생성됨 but 아무도 없음)를 제거하고,
//       클라이언트 흐름을 단순화한다 (입장 = 생성 or 합류).

export interface ClientToServerEvents {
  // userId: 클라이언트가 crypto.randomUUID()로 생성 (서버는 socketId와 매핑만)
  //
  // ★ roomId 일관성 정책: 모든 이벤트에 roomId를 포함한다.
  //    서버는 매 이벤트마다 socketToRoom[socket.id] === data.roomId 교차 검증을 수행.
  //    불일치 시 이벤트를 무시하고 error 응답.
  //    이점: (1) 이벤트 인터페이스 일관성 (2) 핸들러에서 역조회 불필요
  //          (3) 로깅/디버깅 시 이벤트 데이터만으로 컨텍스트 파악 가능
  'room:join':     (data: { roomId: string; userId: string; displayName: string }) => void;
  'room:leave':    (data: { roomId: string }) => void;
  // fire-and-forget: ack 불필요. 서버는 disconnect에서도 동일 cleanup 수행.
  'webrtc:offer':  (data: { roomId: string; targetUserId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:answer': (data: { roomId: string; targetUserId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:ice':    (data: { roomId: string; targetUserId: string; candidate: RTCIceCandidateInit }) => void;
  'media:toggle':  (data: { roomId: string; kind: 'audio'|'video'|'screenShare'; enabled: boolean }) => void;
  'chat:message':  (data: { roomId: string; content: string; timestamp: number }) => void;
}

export interface ServerToClientEvents {
  // participants 배열의 순서 = 입장 순서. isPolite 필드로 Perfect Negotiation 역할 전달.
  'room:joined':        (data: {
    roomId: string;
    participants: Participant[];  // 기존 참가자 목록 (본인 제외)
    you: Participant;             // 본인 정보 (isPolite 포함)
    iceServers: RTCIceServer[];   // 서버가 HMAC 생성하여 전달
  }) => void;
  'room:peer-joined':   (data: { participant: Participant }) => void;
  'room:peer-left':     (data: { userId: string }) => void;
  'webrtc:offer':       (data: { fromUserId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:answer':      (data: { fromUserId: string; sdp: RTCSessionDescriptionInit }) => void;
  'webrtc:ice':         (data: { fromUserId: string; candidate: RTCIceCandidateInit }) => void;
  'media:peer-toggled': (data: { userId: string; kind: 'audio'|'video'|'screenShare'; enabled: boolean }) => void;
  'chat:message':       (data: { userId: string; displayName: string; content: string; timestamp: number }) => void;
  'error':              (data: { code: MeetErrorCode; message: string }) => void;
}

// === room.types.ts ===
export interface Participant {
  userId: string;
  displayName: string;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  joinedAt: number;       // Date.now() — 입장 시각
  isPolite: boolean;      // Perfect Negotiation 역할 (아래 설명 참조)
}

// Perfect Negotiation 역할 배정 규칙:
// - 방에 먼저 입장한 피어 = impolite (isPolite: false)
// - 방에 나중에 입장한 피어 = polite (isPolite: true)
// - 구체적 구현: 새로 입장하는 피어는 항상 isPolite: true
//   기존 피어들은 새 피어와의 연결에서 impolite 역할
// - Mesh에서 N명이면 N*(N-1)/2개의 PC가 생성됨
//   각 PC에서 "먼저 있던 쪽 = impolite, 나중 온 쪽 = polite"

// ★ 동시 입장 경합 조건:
// 두 유저가 동시에 room:join을 보내도 Socket.io 서버는 이벤트를 직렬 처리(Node.js 싱글 스레드).
// RoomManager.join()이 순차 실행되므로 먼저 처리된 소켓이 "먼저 입장한 피어"가 된다.
// 따라서 isPolite 배정에 경합 조건은 존재하지 않는다.

// errors.ts
export enum MeetErrorCode {
  ROOM_FULL         = 'ROOM_FULL',
  // ROOM_NOT_FOUND는 현재 미사용 (암묵적 자동 생성 정책으로 방이 항상 존재).
  // 향후 "초대 전용 방" 기능 추가 시 활성화 가능. 지금은 선언만 유지.
  INVALID_ROOM_CODE = 'INVALID_ROOM_CODE',
  INVALID_DISPLAY_NAME = 'INVALID_DISPLAY_NAME',
  DUPLICATE_USER_ID = 'DUPLICATE_USER_ID',
  PEER_NOT_FOUND    = 'PEER_NOT_FOUND',
  RATE_LIMITED      = 'RATE_LIMITED',
  VALIDATION_ERROR  = 'VALIDATION_ERROR',
  CONNECTION_FAILED = 'CONNECTION_FAILED',  // 재연결 실패 시 클라이언트 전용
  PERMISSION_DENIED = 'PERMISSION_DENIED',  // 클라이언트 전용 — getUserMedia 거부 시
}

// constants.ts
export const MAX_PARTICIPANTS       = 8;
export const RECOMMENDED_MAX        = 4;
export const MESSAGE_MAX_LENGTH     = 500;
export const DISPLAY_NAME_MIN       = 1;
export const DISPLAY_NAME_MAX       = 50;
export const ROOM_CODE_LENGTH       = 6;          // 하이픈 제외 순수 문자 수
export const ROOM_CODE_CHARSET      = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 혼동 문자 제외 (0/O, 1/I)
export const ROOM_CODE_PATTERN      = /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/; // 하이픈 포함 형식 (ABC-D23), CHARSET과 일치
export const ICE_RESTART_MAX        = 3;
export const VIDEO_MAX_BITRATE      = 8_000_000;  // 8 Mbps (1080p)
export const TURN_CREDENTIAL_TTL    = 86400;       // 24시간
export const CHAT_RATE_LIMIT_MS     = 500;         // 채팅 최소 간격
export const SOCKET_RECONNECT_DELAY = 1000;        // 재연결 초기 딜레이
export const SOCKET_RECONNECT_MAX   = 5;           // 재연결 최대 시도

// utils.ts — 방 코드 생성
// ★ 시스템 전체에서 이 함수만 사용. HomePage 등에서 별도 생성 금지.
export function generateRoomCode(): string {
  const arr = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(arr);
  const chars = Array.from(arr, b => ROOM_CODE_CHARSET[b % ROOM_CODE_CHARSET.length]).join('');
  return `${chars.slice(0, 3)}-${chars.slice(3)}`; // "ABC-D23" 형식
}

// validation.ts — Zod 스키마
import { z } from 'zod';
export const roomCodeSchema = z.string().regex(ROOM_CODE_PATTERN, '방 코드 형식: ABC-D23 (하이픈 포함 7자)');
export const displayNameSchema = z.string().min(DISPLAY_NAME_MIN).max(DISPLAY_NAME_MAX).trim();
export const chatMessageSchema = z.string().min(1).max(MESSAGE_MAX_LENGTH).trim();
export const joinDataSchema = z.object({
  roomId: roomCodeSchema,
  userId: z.string().uuid(),
  displayName: displayNameSchema,
});
```

---

### Phase 2: 시그널링 서버 (TDD 핵심)

**목표**: RoomManager + Socket 핸들러 완성. 모든 로직은 테스트 작성 후 구현.

#### 2-A. 시그널링 서버 의존성

```jsonc
// apps/signaling-server/package.json
{
  "name": "@meet/signaling-server",
  "private": true,
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@meet/shared": "workspace:*",
    "socket.io": "^4.7.0",
    "cors": "^2.8.5",
    "dotenv": "^16.4.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "socket.io-client": "^4.7.0",
    "tsx": "^4.7.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0"
  }
}
```

#### 2-B. RoomManager 내부 자료구조

```typescript
// rooms/RoomManager.ts — 서버 메모리 내 방 관리
// 핵심 TDD 대상. 소켓 의존성 없는 순수 클래스.

interface ServerParticipant {
  socketId: string;         // Socket.io 소켓 ID (서버 내부용)
  userId: string;           // 클라이언트가 생성한 UUID
  displayName: string;
  roomId: string;
  joinedAt: number;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
}

interface Room {
  roomId: string;
  participants: Map<string, ServerParticipant>;  // key: socketId
  createdAt: number;
}

class RoomManager {
  private rooms = new Map<string, Room>();           // key: roomId
  private socketToRoom = new Map<string, string>();   // socketId → roomId (빠른 역조회)

  // 방 입장 (방이 없으면 자동 생성)
  join(socketId: string, data: { roomId: string; userId: string; displayName: string }):
    | { ok: true; room: Room; participant: ServerParticipant; existingPeers: ServerParticipant[] }
    | { ok: false; error: MeetErrorCode }
  {
    // 1. roomId Zod 검증
    // 2. displayName Zod 검증
    // 3. 이미 이 socketId가 다른 방에 있으면 먼저 leave 처리
    // 4. 방이 없으면 새 Room 생성 (암묵적 자동 생성)
    // 5. participants.size >= MAX_PARTICIPANTS → ROOM_FULL 반환
    // 6. 동일 socketId 중복 방지
    // 7. ★ 동일 userId 중복 검증: room.participants에 같은 userId가 이미 있으면
    //    DUPLICATE_USER_ID 에러 반환 (다른 소켓이 같은 userId로 입장 방지)
    //    → findSocketIdByUserId()가 잘못된 소켓을 반환하는 버그 예방
    // 8. participant 생성, room.participants에 추가
    // 9. socketToRoom에 매핑 추가
    // 10. existingPeers (본인 제외) 반환
  }

  // 방 퇴장
  leave(socketId: string): { roomId: string; remainingPeers: ServerParticipant[] } | null {
    // 1. socketToRoom에서 roomId 조회
    // 2. room.participants에서 socketId 제거
    // 3. socketToRoom에서 제거
    // 4. participants가 비었으면 room 자체 삭제 (빈 방 미보존)
    // 5. remainingPeers 반환 (브로드캐스트용)
  }

  // 소켓 연결 해제 시 정리 (disconnect 이벤트)
  cleanup(socketId: string): { roomId: string; userId: string; remainingPeers: ServerParticipant[] } | null

  // 조회 메서드
  getRoom(roomId: string): Room | undefined
  getParticipantBySocketId(socketId: string): ServerParticipant | undefined
  findSocketIdByUserId(roomId: string, userId: string): string | undefined
  getRoomCount(): number  // 모니터링용
  getRoomIdBySocketId(socketId: string): string | undefined  // roomId 교차 검증용
}
```

#### 2-C. Socket 미들웨어 상세

```typescript
// middleware/validation.ts — 모든 이벤트 데이터의 Zod 검증
// Socket.io의 use() 미들웨어가 아닌, 각 핸들러 앞단의 유틸리티 함수로 구현.
// 이유: Socket.io 미들웨어는 connection 단계에서만 동작하며, 개별 이벤트 검증은 불가.
function validateEvent<T>(schema: z.ZodSchema<T>, data: unknown):
  | { ok: true; data: T }
  | { ok: false; error: string }

// ★ roomId 교차 검증 — room:join을 제외한 모든 이벤트 핸들러 앞단에서 호출
function verifyRoomMembership(
  socketId: string, roomId: string, roomManager: RoomManager
): boolean {
  return roomManager.getRoomIdBySocketId(socketId) === roomId;
  // false 시: socket.emit('error', { code: 'VALIDATION_ERROR', message: 'roomId mismatch' })
}

// middleware/auth.ts — 연결 단계 미들웨어
// 현재 단계에서는 인증 토큰 없음 (로컬 전용 시스템).
// displayName이 Zod 검증을 통과하고, 기본적인 형식 확인만 수행.
// 향후 확장 시 JWT 기반 인증으로 교체 가능한 인터페이스 유지.
io.use((socket, next) => {
  const { displayName } = socket.handshake.auth;
  const result = displayNameSchema.safeParse(displayName);
  if (!result.success) return next(new Error('INVALID_DISPLAY_NAME'));
  next();
});

// middleware/rateLimit.ts — 이벤트별 레이트 리밋
// 구현: socketId별 Map<eventName, lastTimestamp>
// chat:message → 500ms 간격 제한
// room:join → 2000ms 간격 제한 (방 스팸 입장 방지)
const rateLimits: Record<string, number> = {
  'chat:message': 500,
  'room:join': 2000,
};
// 레이트 리밋 초과 시: socket.emit('error', { code: MeetErrorCode.RATE_LIMITED, message })
// 이벤트 핸들러 실행을 차단하고 에러만 응답.
```

#### 2-D. 핸들러 상세 흐름

```typescript
// socket/handlers/roomHandlers.ts

// room:join 흐름:
// 1. validateEvent(joinDataSchema, data)
// 2. roomManager.join(socket.id, data)
// 3. 실패 시 → socket.emit('error', { code, message })
// 4. 성공 시:
//    a. socket.join(roomId)  — Socket.io Room 입장 (브로드캐스트용)
//    b. HMAC TURN 크리덴셜 생성
//    c. socket.emit('room:joined', {
//         roomId,
//         participants: existingPeers.map(toParticipant),  // isPolite: false (기존 피어)
//         you: { ...toParticipant(newPeer), isPolite: true }, // 신규 = polite
//         iceServers: [stun, { urls, username, credential }],
//       })
//    d. socket.to(roomId).emit('room:peer-joined', {
//         participant: { ...toParticipant(newPeer), isPolite: true },
//       })
//    ※ 기존 피어는 room:peer-joined를 받으면 새 PC를 생성하며,
//      자신은 impolite 역할(먼저 있었으므로), 새 피어는 polite 역할.

// disconnect 흐름:
// 1. roomManager.cleanup(socket.id)
// 2. 결과가 null이면 무시 (방에 속하지 않은 소켓)
// 3. socket.to(roomId).emit('room:peer-left', { userId })

// socket/handlers/webrtcHandlers.ts
// 순수 릴레이: SDP/ICE 내용을 절대 수정하지 않고 그대로 전달.
// targetUserId → socketId 변환만 수행.
//
// ★ 모든 이벤트에 roomId가 포함되므로 역조회 불필요.
//    서버는 socketToRoom[socket.id] === data.roomId 교차 검증만 수행.
//
// 1. verifyRoomMembership(socket.id, data.roomId, roomManager)
//    → false이면 무시 + error 응답 (VALIDATION_ERROR)
// 2. roomManager.findSocketIdByUserId(data.roomId, data.targetUserId) 로 소켓 ID 조회
//    → null이면 PEER_NOT_FOUND 에러
// 3. io.to(targetSocketId).emit('webrtc:offer', { fromUserId: senderUserId, sdp })
// ※ sender 자신에게는 전달하지 않음 (io.to는 특정 소켓에만)

// socket/handlers/chatHandlers.ts
// 채팅 메시지 브로드캐스트 + 레이트리밋
//
// chat:message 흐름:
// 1. rateLimit 검사 (CHAT_RATE_LIMIT_MS = 500ms)
//    → 초과 시 socket.emit('error', { code: RATE_LIMITED, message })
// 2. validateEvent(chatMessageSchema, data.content)
// 3. verifyRoomMembership(socket.id, data.roomId, roomManager)
// 4. participant 조회 → displayName 획득
// 5. ★ io.in(roomId).emit('chat:message', { ... })  — 발신자 포함 브로드캐스트
//    (socket.to는 발신자 제외이므로 사용하지 않음)
//    이유: 클라이언트에서 data.userId === myUserId로 isMine을 판별하므로
//    발신자도 서버 메시지를 수신해야 함. 서버 타임스탬프 기준 정렬 보장.

// socket/handlers/mediaHandlers.ts
// 미디어 토글 브로드캐스트
//
// media:toggle 흐름:
// 1. verifyRoomMembership(socket.id, data.roomId, roomManager)
//    → false이면 VALIDATION_ERROR 에러
// 2. validateEvent: kind는 'audio'|'video'|'screenShare', enabled는 boolean
// 3. RoomManager의 participant 미디어 상태 업데이트 (isAudioEnabled/isVideoEnabled/isScreenSharing)
//    → 새로 입장하는 피어가 room:joined에서 정확한 미디어 상태를 받기 위함
// 4. socket.to(roomId).emit('media:peer-toggled', { userId, kind, enabled })
//    — 발신자 제외 (본인은 이미 로컬 상태를 알고 있으므로)

// socket/handlers/roomHandlers.ts — room:leave 흐름:
// 1. verifyRoomMembership(socket.id, data.roomId, roomManager)
// 2. roomManager.leave(socket.id)
// 3. socket.leave(roomId)  — Socket.io Room 퇴장
// 4. socket.to(roomId).emit('room:peer-left', { userId })
// ★ disconnect 핸들러의 cleanup과 중복 방지:
//    leave()가 socketToRoom에서 제거하므로, 이후 disconnect 발생 시
//    cleanup()은 null 반환 → 이중 room:peer-left 전송 없음.
```

#### 2-E. 서버 진입점과 Graceful Shutdown

```typescript
// src/index.ts
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { attachHandlers } from './socket';
import { RoomManager } from './rooms/RoomManager';

const PORT = parseInt(process.env.PORT || '4000');
// CORS: 콤마 구분 다중 오리진 지원 또는 개발 시 '*' 허용
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'https://localhost';

const httpServer = createServer((req, res) => {
  // /health/live — 프로세스 살아있음
  if (req.url === '/health/live') {
    res.writeHead(200).end('ok');
    return;
  }
  // /health/ready — 소켓 서버 준비됨 (engine이 실제로 listening 상태인지 확인)
  if (req.url === '/health/ready') {
    const ready = httpServer.listening && io.engine != null;
    res.writeHead(ready ? 200 : 503).end(ready ? 'ready' : 'not ready');
    return;
  }
  res.writeHead(404).end();
});

const roomManager = new RoomManager();
const io = new SocketIOServer(httpServer, {
  cors: { origin: CORS_ORIGIN, credentials: true },
  pingTimeout: 20000,
  pingInterval: 25000,
});

attachHandlers(io, roomManager);
httpServer.listen(PORT, () => console.log(`Signaling server on :${PORT}`));

// Graceful Shutdown
function shutdown() {
  console.log('Shutting down...');
  io.disconnectSockets(true);   // 모든 소켓에 disconnect 이벤트 발생
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5000); // 5초 안에 안 끝나면 강제 종료
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
```

#### 2-F. 테스트 목록

```typescript
// RoomManager.test.ts — 순수 단위 테스트 (소켓 없음)
describe('RoomManager', () => {
  it('join: 방이 없으면 자동 생성, existingPeers 빈 배열 반환')
  it('join: 두 번째 참가자에게 첫 번째 참가자가 existingPeers로 반환')
  it('join: MAX_PARTICIPANTS 초과 시 ROOM_FULL 에러 반환')
  it('join: 잘못된 roomId 형식에 INVALID_ROOM_CODE 에러 반환')
  it('join: 빈 displayName에 INVALID_DISPLAY_NAME 에러 반환')
  it('join: 동일 socketId 중복 입장 방지')
  it('join: 동일 userId 다른 소켓으로 같은 방 입장 시 DUPLICATE_USER_ID 에러')
  it('join: 이미 다른 방에 있는 socketId는 기존 방에서 자동 leave 후 입장')
  it('leave: 참가자 제거 후 remainingPeers 정확히 반환')
  it('leave: 마지막 참가자 퇴장 시 방 자체 삭제')
  it('leave: 존재하지 않는 socketId에 null 반환')
  it('cleanup: socketId로 방 찾아서 제거 (disconnect 시나리오)')
  it('findSocketIdByUserId: userId → socketId 정확히 변환')
  it('findSocketIdByUserId: 없는 userId에 undefined 반환')
  it('getRoomCount: 빈 상태 0, 방 생성 후 1, 삭제 후 0')
})

// signaling.integration.test.ts — 실 Socket.io 인메모리 서버 사용
describe('Socket.io signaling integration', () => {
  let httpServer: Server, io: SocketIOServer;
  let clientA: Socket, clientB: Socket;

  beforeAll(async () => {
    httpServer = createServer();
    io = new SocketIOServer(httpServer);
    const roomManager = new RoomManager();
    attachHandlers(io, roomManager);
    await new Promise(r => httpServer.listen(0, r));
    const port = (httpServer.address() as any).port;
    clientA = ioc(`http://localhost:${port}`, { auth: { displayName: 'Alice' } });
    clientB = ioc(`http://localhost:${port}`, { auth: { displayName: 'Bob' } });
  });
  afterAll(() => { clientA.close(); clientB.close(); io.close(); });

  it('auth 미들웨어: displayName 없으면 연결 거부')
  it('room:join → room:joined: 첫 참가자에게 빈 participants 배열')
  it('room:join → room:joined: 두 번째 참가자에게 첫 참가자 포함된 participants')
  it('room:join → room:joined: iceServers 배열에 STUN + TURN 포함')
  it('room:join → room:peer-joined: 기존 참가자에게 새 피어 알림')
  it('room:peer-joined의 participant.isPolite === true 확인')
  it('webrtc:offer → targetUserId에게만 전달, fromUserId 포함')
  it('webrtc:answer → targetUserId에게만 전달, fromUserId 포함')
  it('webrtc:ice → targetUserId에게만 전달, fromUserId 포함')
  it('webrtc:offer → 존재하지 않는 targetUserId에 PEER_NOT_FOUND 에러')
  it('disconnect → room:peer-left를 남은 참가자에게 전달')
  it('MAX_PARTICIPANTS 초과 join → error ROOM_FULL')
  it('chat:message → 같은 방 참가자에게 브로드캐스트 (발신자 포함)')
  it('chat:message 500ms 레이트리밋 → RATE_LIMITED 에러')
  it('media:toggle → media:peer-toggled 브로드캐스트')
  it('webrtc:offer에 잘못된 roomId → VALIDATION_ERROR (교차 검증)')
  it('room:leave → 서버가 socketToRoom에서 제거')
})

// turnCredentials.test.ts
describe('HMAC TURN credentials', () => {
  it('username 형식: "{timestamp}:{random}" 패턴')
  it('timestamp는 현재시각 + TTL(86400) 이후')
  it('credential은 username의 HMAC-SHA1(secret) base64')
  it('다른 secret → 다른 credential')
  it('반환값에 urls, username, credential, ttl 필드 모두 존재')
})
```

#### 2-G. 구현 체크리스트

- [x] `apps/signaling-server/package.json` + tsconfig.json
- [x] `src/index.ts` — HTTP 서버 + 소켓 초기화 + health + graceful shutdown
- [x] `src/rooms/RoomManager.ts` — 단위 테스트 15개 통과
- [x] `src/socket/index.ts` — `attachHandlers(io, roomManager)` 진입점
- [x] `src/socket/handlers/roomHandlers.ts` — join/leave 흐름
- [x] `src/socket/handlers/webrtcHandlers.ts` — 순수 릴레이
- [x] `src/socket/handlers/chatHandlers.ts` — 메시지 + 레이트리밋
- [x] `src/socket/handlers/mediaHandlers.ts` — toggle 브로드캐스트
- [x] `src/socket/middleware/auth.ts` — displayName 검증
- [x] `src/socket/middleware/rateLimit.ts` — 이벤트별 레이트리밋
- [x] `src/utils/turnCredentials.ts` — HMAC-SHA1 (RFC 8489 §9.2)
- [x] `src/utils/logger.ts` — console.log 래퍼 (추후 교체 가능)
- [x] 통합 테스트 17개 통과
- [x] TURN 크리덴셜 테스트 5개 통과

**TURN 크리덴셜 API는 시그널링 서버가 room:joined에서 직접 생성하여 전달한다.**
**Next.js API Route (`/api/turn-credentials`)는 불필요 → 삭제.**
이유: 클라이언트가 별도 HTTP 요청을 보내는 것보다, 시그널링 연결 시 함께 받는 것이 단순하고 빠르다.

> **스케일링 참고**: 시그널링 서버는 단일 인스턴스를 전제한다. Socket.io 방(room)은 인메모리이므로,
> 수평 확장 시 인스턴스 간 방 상태가 분리된다. Mesh P2P(상한 8인)에서는 시그널링 부하가 극히 낮으므로
> 단일 서버로 충분하다. 향후 필요 시 Redis Adapter(`@socket.io/redis-adapter`)로 확장 가능.

---

### Phase 3: coturn + HTTPS 인프라 구성

**목표**: STUN/TURN/HTTPS가 실제로 동작하는 것을 CLI 툴로 검증.

#### 3-A. coturn 설정

```ini
# infra/coturn/turnserver.conf
# 이 파일은 참조용. 실제 실행은 scripts/start-coturn.sh가 CLI 플래그로 IP를 주입.
listening-port=3478
listening-ip=0.0.0.0
# external-ip는 스크립트에서 동적 주입
realm=meet.local
lt-cred-mech
use-auth-secret
# static-auth-secret는 스크립트에서 환경변수로 주입
allow-loopback-peers
no-multicast-peers
fingerprint
log-file=stdout
min-port=49152
max-port=65535
verbose
# macOS 방화벽 참고:
# System Settings → Network → Firewall → Options → turnserver "Allow incoming"
# 또는: sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add $(which turnserver)
```

```bash
# scripts/start-coturn.sh
#!/usr/bin/env bash
set -euo pipefail

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "127.0.0.1")

PUBLIC_IP=$(curl -s --max-time 3 https://api.ipify.org 2>/dev/null \
         || echo "$LAN_IP")

TURN_SECRET="${TURN_SECRET:-local-dev-secret}"

echo "=== coturn 시작 ==="
echo "  LAN IP:    $LAN_IP"
echo "  PUBLIC IP: $PUBLIC_IP"
echo "  REALM:     meet.local"
echo "  PORT:      3478"
echo "  RELAY:     49152-65535"

turnserver \
  --listening-port=3478 \
  --listening-ip=0.0.0.0 \
  --external-ip="$PUBLIC_IP/$LAN_IP" \
  --realm=meet.local \
  --lt-cred-mech \
  --use-auth-secret \
  --static-auth-secret="$TURN_SECRET" \
  --allow-loopback-peers \
  --no-multicast-peers \
  --fingerprint \
  --log-file=stdout \
  --min-port=49152 \
  --max-port=65535 \
  --verbose
```

#### 3-B. mkcert HTTPS (로컬 LAN용)

```bash
# scripts/setup-mkcert.sh
#!/usr/bin/env bash
set -euo pipefail

CERT_DIR="$(cd "$(dirname "$0")/../infra/certs" && pwd)"
mkdir -p "$CERT_DIR"

mkcert -install  # 로컬 CA 생성 + 시스템 키체인 등록

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "127.0.0.1")

cd "$CERT_DIR"
mkcert localhost 127.0.0.1 "$LAN_IP"
# → localhost+2.pem, localhost+2-key.pem

echo ""
echo "=== 인증서 생성 완료 ==="
echo "  인증서: $CERT_DIR/localhost+2.pem"
echo "  키:     $CERT_DIR/localhost+2-key.pem"
echo ""
echo "모바일에 CA 설치 (iOS):"
echo "  1. CA 파일: $(mkcert -CAROOT)/rootCA.pem"
echo "  2. AirDrop으로 iOS에 전송"
echo "  3. 설정 → 프로파일 설치"
echo "  4. 설정 → 일반 → 정보 → 인증서 신뢰 설정 → rootCA 활성화"
echo ""
echo "모바일에 CA 설치 (Android):"
echo "  1. rootCA.pem을 기기에 전송"
echo "  2. 설정 → 보안 → 인증서 설치 → CA 인증서"
```

#### 3-C. DuckDNS + Let's Encrypt (외부 인터넷용)

```bash
# scripts/setup-letsencrypt.sh
#!/usr/bin/env bash
set -euo pipefail

# ┌─────────────────────────────────────────────────────────┐
# │ 사전 조건:                                               │
# │ 1. https://www.duckdns.org 에서 도메인 등록               │
# │ 2. 토큰 발급                                             │
# │ 3. .env.infra 파일에 DUCKDNS_TOKEN, DUCKDNS_DOMAIN 설정  │
# └─────────────────────────────────────────────────────────┘

source "$(dirname "$0")/../.env.infra" 2>/dev/null || true

DUCKDNS_TOKEN="${DUCKDNS_TOKEN:?'.env.infra에 DUCKDNS_TOKEN 설정 필요'}"
DUCKDNS_DOMAIN="${DUCKDNS_DOMAIN:?'.env.infra에 DUCKDNS_DOMAIN 설정 필요'}"  # 예: mymeet
DOMAIN="${DUCKDNS_DOMAIN}.duckdns.org"

echo "=== DuckDNS IP 갱신 ==="
curl -s "https://www.duckdns.org/update?domains=$DUCKDNS_DOMAIN&token=$DUCKDNS_TOKEN&ip="
echo ""

# certbot에 DuckDNS DNS-01 인증 플러그인 사용 (대화형 --manual 대신)
# pip3 install certbot-dns-duckdns
# 이 플러그인이 자동으로 DNS TXT 레코드를 설정하므로 비대화형 실행 가능
echo "=== Let's Encrypt 인증서 발급 ==="
DUCKDNS_CREDENTIALS="$(mktemp)"
echo "dns_duckdns_token = $DUCKDNS_TOKEN" > "$DUCKDNS_CREDENTIALS"
chmod 600 "$DUCKDNS_CREDENTIALS"

certbot certonly \
  --non-interactive \
  --agree-tos \
  --email "admin@${DOMAIN}" \
  --authenticator dns-duckdns \
  --dns-duckdns-credentials "$DUCKDNS_CREDENTIALS" \
  --dns-duckdns-propagation-seconds 60 \
  -d "$DOMAIN"

rm -f "$DUCKDNS_CREDENTIALS"

echo ""
echo "=== 인증서 발급 완료 ==="
echo "  fullchain: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
echo "  privkey:   /etc/letsencrypt/live/$DOMAIN/privkey.pem"
echo ""
echo "자동 갱신 cron (12시간마다):"
echo '  0 */12 * * * certbot renew --quiet && nginx -s reload'
```

#### 3-D. Nginx 설정

```nginx
# infra/nginx/nginx.conf — Homebrew Nginx 메인 설정
# macOS Homebrew Nginx 경로: /opt/homebrew/etc/nginx/nginx.conf
# 이 파일을 /opt/homebrew/etc/nginx/nginx.conf 에 심볼릭 링크하거나 include

worker_processes auto;
events { worker_connections 1024; }

http {
    # mime.types는 Homebrew Nginx의 기본 경로에서 가져온다.
    # nginx -c 로 커스텀 설정을 사용할 때 상대경로 mime.types는 프로젝트 디렉토리를 가리키므로 실패.
    include       /opt/homebrew/etc/nginx/mime.types;
    default_type  application/octet-stream;
    sendfile      on;
    keepalive_timeout 65;

    # WebSocket upgrade 매핑
    map $http_upgrade $connection_upgrade {
        default upgrade;
        ''      close;
    }

    # ⚠ local.conf와 external.conf는 동시에 사용 불가 (포트 80/443 충돌).
    # 개발 환경에 따라 하나만 심볼릭 링크하여 사용:
    #   ln -sf local.conf sites/active.conf    (LAN 개발 시)
    #   ln -sf external.conf sites/active.conf (외부 접속 시)
    include sites/active.conf;
}
```

```nginx
# infra/nginx/sites/local.conf — mkcert 기반 (LAN용)
# ssl_certificate 경로를 setup-mkcert.sh로 생성된 실제 경로로 수정할 것

server {
    listen 80;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;  # Nginx 1.25+: listen 지시어에서 분리
    server_name localhost 127.0.0.1;

    # mkcert 인증서 경로 (setup-mkcert.sh 실행 후 실제 경로로 교체)
    # ★ 아래 절대 경로는 예시. setup-mkcert.sh 출력에서 실제 경로를 확인하여 교체.
    #    프로젝트 루트 기준: $PROJECT_ROOT/infra/certs/localhost+2.pem
    ssl_certificate     /Users/pc/Documents/study/simple_meet/infra/certs/localhost+2.pem;
    ssl_certificate_key /Users/pc/Documents/study/simple_meet/infra/certs/localhost+2-key.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;

    # Next.js (HMR WebSocket 포함)
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }

    # Socket.io — WebSocket 업그레이드 헤더 필수
    location /socket.io/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 86400;   # 24시간 — 장기 WebSocket 유지
        proxy_send_timeout 86400;
        proxy_buffering off;        # 스트리밍 필수
    }
}
```

```nginx
# infra/nginx/sites/external.conf — Let's Encrypt 기반 (외부용)
# setup-letsencrypt.sh 실행 후 사용.
# ★ 아래 'mymeet' 부분을 사용자의 실제 DuckDNS 서브도메인으로 치환할 것.
#    .env.infra의 DUCKDNS_DOMAIN 값과 반드시 일치시킨다.
#    예: sed -i '' 's/mymeet/yoursubdomain/g' infra/nginx/sites/external.conf

server {
    listen 80;
    server_name mymeet.duckdns.org;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;  # Nginx 1.25+: listen 지시어에서 분리
    server_name mymeet.duckdns.org;

    ssl_certificate     /etc/letsencrypt/live/mymeet.duckdns.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/mymeet.duckdns.org/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;

    # location 블록은 local.conf와 동일 (생략)
    # include snippets/proxy-locations.conf; 로 공유 가능
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 86400;
        proxy_send_timeout 86400;
        proxy_buffering off;
    }
}
```

#### 3-E. 개발 스택 통합 시작 스크립트

```bash
# scripts/dev.sh — 전체 스택 단일 명령 시작
#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

# 색상 출력
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

echo -e "${GREEN}=== Simple Meet 개발 스택 시작 ===${NC}"

# 1. 사전 조건 확인
for cmd in turnserver nginx node pnpm; do
  if ! command -v "$cmd" &>/dev/null; then
    echo -e "${RED}ERROR: $cmd 설치 필요 (brew install $cmd)${NC}"
    exit 1
  fi
done

# 2. 의존성 설치 (필요시)
if [ ! -d "node_modules" ]; then
  echo -e "${YELLOW}의존성 설치 중...${NC}"
  pnpm install
fi

# 3. shared 패키지 빌드
echo -e "${YELLOW}shared 패키지 빌드...${NC}"
pnpm --filter @meet/shared build

# 4. 서비스 시작 (백그라운드)
echo -e "${YELLOW}coturn 시작...${NC}"
bash scripts/start-coturn.sh &
COTURN_PID=$!

echo -e "${YELLOW}Nginx 시작...${NC}"
nginx -c "$PROJECT_ROOT/infra/nginx/nginx.conf" &
NGINX_PID=$!

echo -e "${YELLOW}시그널링 서버 시작...${NC}"
pnpm --filter @meet/signaling-server dev &
SIGNALING_PID=$!

echo -e "${YELLOW}Next.js 개발 서버 시작...${NC}"
pnpm --filter @meet/web dev &
NEXTJS_PID=$!

# 5. Ctrl+C로 전체 종료
cleanup() {
  echo -e "\n${YELLOW}전체 스택 종료 중...${NC}"
  kill $COTURN_PID $SIGNALING_PID $NEXTJS_PID 2>/dev/null
  nginx -s stop 2>/dev/null
  echo -e "${GREEN}종료 완료${NC}"
}
trap cleanup EXIT INT TERM

echo -e "${GREEN}=== 모든 서비스 시작 완료 ===${NC}"
echo "  Next.js:   https://localhost (via Nginx)"
echo "  Signaling: ws://localhost:4000 (via Nginx → wss://localhost/socket.io/)"
echo "  coturn:    stun/turn:localhost:3478"
echo ""
echo "Ctrl+C로 전체 종료"

wait
```

#### 3-F. Nginx 시작 스크립트

```bash
# scripts/start-nginx.sh
#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NGINX_CONF="$PROJECT_ROOT/infra/nginx/nginx.conf"

# 설정 문법 검증
nginx -t -c "$NGINX_CONF"
if [ $? -ne 0 ]; then
  echo "ERROR: Nginx 설정 문법 오류"
  exit 1
fi

# 기존 Nginx 중지 후 시작
nginx -s stop 2>/dev/null || true
sleep 0.5
nginx -c "$NGINX_CONF"
echo "Nginx 시작 완료 (443, 80)"
```

---

### 🔒 인프라 검증 게이트 (PART 1 완료 조건)

**이 체크리스트를 100% 통과해야 PART 2(프론트엔드) 진입 허용.**

#### 검증 1: coturn STUN 동작 확인

```bash
# coturn이 실행 중인 상태에서:
turnutils_stunclient -p 3478 127.0.0.1

# 성공 출력 예시:
# STUN binding request successful
# XOR-MAPPED-ADDRESS: 123.45.67.89:54321  ← 공인 IP 발견됨
```

#### 검증 2: coturn TURN 릴레이 동작 확인

```bash
# HMAC 인증 포함 TURN 릴레이 테스트 (-y: 클라이언트가 서버 역할도 담당)
TURN_USER=$(node -e "
  const crypto = require('crypto');
  const ttl = 86400;
  const ts = Math.floor(Date.now()/1000) + ttl;
  const user = ts + ':testpeer';
  const cred = crypto.createHmac('sha1','local-dev-secret').update(user).digest('base64');
  console.log(user + ' ' + cred);
")
USER=$(echo $TURN_USER | cut -d' ' -f1)
PASS=$(echo $TURN_USER | cut -d' ' -f2)

turnutils_uclient -y -v -u "$USER" -w "$PASS" -p 3478 127.0.0.1

# 성공 지표:
# "Relay allocation successful"
# "bytes sent via TURN relay" 메시지 출력
```

#### 검증 3: 시그널링 서버 모든 테스트 통과

```bash
pnpm --filter @meet/signaling-server test
# → RoomManager: 14/14 passed
# → signaling integration: 15/15 passed
# → turnCredentials: 5/5 passed
```

#### 검증 4: 시그널링 서버 room:joined에 iceServers 포함 확인

```bash
# 시그널링 서버 실행 상태에서 Socket.io 클라이언트로 직접 확인:
node -e "
  const { io } = require('socket.io-client');
  const socket = io('http://localhost:4000', { auth: { displayName: 'Test' } });
  socket.emit('room:join', { roomId: 'ABCD23', userId: crypto.randomUUID(), displayName: 'Test' });
  socket.on('room:joined', (data) => {
    console.log('iceServers:', JSON.stringify(data.iceServers, null, 2));
    const hasTurn = data.iceServers.some(s => s.urls?.includes('turn:'));
    const hasStun = data.iceServers.some(s => s.urls?.includes('stun:'));
    console.log('STUN:', hasStun ? '✅' : '❌');
    console.log('TURN:', hasTurn ? '✅' : '❌');
    console.log('credential 존재:', data.iceServers.some(s => s.credential) ? '✅' : '❌');
    socket.close();
  });
"
```

#### 검증 5: 온라인 Trickle ICE 툴로 STUN/TURN 확인

```
브라우저에서 https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/ 접속

STUN 서버 추가:
  stun:127.0.0.1:3478

TURN 서버 추가:
  turn:127.0.0.1:3478
  username: (검증 2에서 생성한 USER)
  credential: (검증 2에서 생성한 PASS)

"Gather candidates" 클릭 후 확인:
  ✅ srflx 타입 candidate 존재 → STUN 정상
  ✅ relay 타입 candidate 존재 → TURN 정상
```

#### 검증 6: Nginx HTTPS + WSS 동작

> **참고**: 이 시점에서 Next.js(`@meet/web`)는 아직 생성되지 않았다.
> HTTPS 검증은 Nginx의 SSL 종료 자체가 동작하는지만 확인하며,
> Next.js 응답 여부는 PART 2 이후에 확인한다.
> `curl`이 HTTPS 연결에 성공하면(200 또는 502) SSL 종료는 정상이다.

```bash
# HTTPS 응답 확인 (Next.js가 아직 없으므로 Nginx 자체 응답(502) 또는 정상 응답 확인)
# 이 검증의 목적: Nginx SSL 종료가 정상 동작하는가? (백엔드 앱 유무와 무관)
curl -sk -o /dev/null -w '%{http_code}' https://localhost/
# → 502 (Next.js 미실행) 또는 200 (실행 중) — 둘 다 HTTPS 동작 확인됨.
# 연결 자체가 실패하면(curl: (35) SSL...) HTTPS 설정 오류.

# WSS 실제 연결 확인 (curl은 WebSocket 핸드셰이크 불가, Socket.io 클라이언트 사용)
node -e "
  const { io } = require('socket.io-client');
  const s = io('https://localhost', {
    rejectUnauthorized: false,
    transports: ['websocket'],
    auth: { displayName: 'test' },
    timeout: 5000,
  });
  s.on('connect', () => { console.log('✅ WSS via Nginx'); s.close(); });
  s.on('connect_error', (e) => { console.error('❌ WSS 실패:', e.message); process.exit(1); });
"

# 인증서 정보 확인
openssl s_client -connect localhost:443 -brief 2>/dev/null | grep "Verification"
```

#### 검증 7: Node.js 순수 WebRTC P2P 연결 테스트 (최종 게이트)

**프론트엔드 UI 없이 순수 Node.js Socket.io 클라이언트 + 브라우저 evaluate로 검증.**

기존 문제: 원래 검증 7은 `page.goto('/room/...')` 으로 프론트엔드 페이지에 접속했으나,
PART 2(프론트엔드)가 아직 구현되지 않은 상태이므로 실행 불가능했음.

해결: **최소한의 인라인 HTML을 Playwright page에 직접 주입**하여 프론트엔드 의존 없이 검증.
Socket.io CDN + WebRTC API만 사용하며, 시그널링 서버와 coturn만 동작하면 됨.

```typescript
// scripts/validate-webrtc-stack.ts
// 프론트엔드 의존 없음. coturn + signaling-server만 실행 중이면 됨.
import { chromium } from 'playwright';

const SIGNALING_URL = 'http://localhost:4000';
const ROOM_ID = 'TST-KR2';  // ROOM_CODE_CHARSET 범위 내, 하이픈 포함 형식

// 브라우저에 주입할 최소 WebRTC 테스트 코드
const TEST_HTML = `
<!DOCTYPE html><html><head>
<script src="https://cdn.socket.io/4.7.4/socket.io.min.js"></script>
</head><body><script>
  const SIGNALING_URL = '${SIGNALING_URL}';
  const ROOM_ID = '${ROOM_ID}';
  const userId = crypto.randomUUID();
  const displayName = 'Peer_' + userId.slice(0, 4);

  window.__state = { connected: false, iceCandidates: [], error: null };

  const socket = io(SIGNALING_URL, { auth: { displayName } });
  let pc = null;

  socket.on('room:joined', async (data) => {
    window.__state.iceServers = data.iceServers;
    // 기존 피어가 있으면 PC 생성 + offer
    if (data.participants.length > 0) {
      const peer = data.participants[0];
      pc = createPC(data.iceServers, peer.userId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:offer', { roomId: ROOM_ID, targetUserId: peer.userId, sdp: pc.localDescription });
    }
  });

  socket.on('room:peer-joined', async (data) => {
    // 새 피어 입장 → 아직 PC 없으면 대기 (새 피어가 offer를 보냄)
  });

  socket.on('webrtc:offer', async (data) => {
    pc = createPC(window.__state.iceServers, data.fromUserId);
    await pc.setRemoteDescription(data.sdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('webrtc:answer', { roomId: ROOM_ID, targetUserId: data.fromUserId, sdp: pc.localDescription });
  });

  socket.on('webrtc:answer', async (data) => {
    if (pc) await pc.setRemoteDescription(data.sdp);
  });

  socket.on('webrtc:ice', async (data) => {
    if (pc) await pc.addIceCandidate(data.candidate);
  });

  function createPC(iceServers, remoteUserId) {
    const pc = new RTCPeerConnection({ iceServers });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        window.__state.iceCandidates.push(e.candidate.candidate);
        socket.emit('webrtc:ice', { roomId: ROOM_ID, targetUserId: remoteUserId, candidate: e.candidate });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') window.__state.connected = true;
    };
    // 더미 데이터 채널 (미디어 없이도 ICE 동작시키기 위해)
    pc.createDataChannel('test');
    return pc;
  }

  socket.emit('room:join', { roomId: ROOM_ID, userId, displayName });
</script></body></html>
`;

async function validateWebRTCStack() {
  const browser = await chromium.launch();
  const [ctx1, ctx2] = await Promise.all([
    browser.newContext({ ignoreHTTPSErrors: true }),
    browser.newContext({ ignoreHTTPSErrors: true }),
  ]);
  const [page1, page2] = await Promise.all([ctx1.newPage(), ctx2.newPage()]);

  // 인라인 HTML 주입 (프론트엔드 서버 불필요)
  // ★ page.setContent()는 about:blank 오리진으로 로드되어 CORS 문제 발생 가능.
  //    page.goto('data:text/html,...')도 동일. 해결: 간단한 HTTP 서버로 서빙.
  const { createServer } = await import('http');
  const testServer = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(TEST_HTML);
  });
  await new Promise<void>(r => testServer.listen(0, r));
  const testPort = (testServer.address() as any).port;

  await page1.goto(`http://localhost:${testPort}`);
  await new Promise(r => setTimeout(r, 1000)); // 첫 피어 입장 대기
  await page2.goto(`http://localhost:${testPort}`);

  // 두 피어 모두 'connected' 상태 대기 (30초 타임아웃)
  await Promise.all([
    page1.waitForFunction(() => (window as any).__state.connected === true, { timeout: 30_000 }),
    page2.waitForFunction(() => (window as any).__state.connected === true, { timeout: 30_000 }),
  ]);

  const [state1, state2] = await Promise.all([
    page1.evaluate(() => (window as any).__state),
    page2.evaluate(() => (window as any).__state),
  ]);

  const hasRelay = (cands: string[]) => cands.some(c => c.includes('typ relay'));
  const hasSrflx = (cands: string[]) => cands.some(c => c.includes('typ srflx'));

  console.log('✅ P2P 연결 성립');
  console.log(`   Peer1 ICE candidates: ${state1.iceCandidates.length}개`);
  console.log(`     srflx: ${hasSrflx(state1.iceCandidates)}, relay: ${hasRelay(state1.iceCandidates)}`);
  console.log(`   Peer2 ICE candidates: ${state2.iceCandidates.length}개`);
  console.log(`     srflx: ${hasSrflx(state2.iceCandidates)}, relay: ${hasRelay(state2.iceCandidates)}`);

  await browser.close();
  testServer.close();
  console.log('✅ 백엔드 인프라 검증 완료 — PART 2 진입 허용');
}

validateWebRTCStack().catch(e => {
  console.error('❌ 검증 실패:', e.message);
  process.exit(1);
});
```

```bash
# 실행 방법 (coturn + signaling-server만 실행 상태)
# ★ 검증 7 실행 시 시그널링 서버 CORS를 열어야 함 (테스트 서버가 임의 포트 사용):
CORS_ORIGIN='*' pnpm --filter @meet/signaling-server dev &
pnpm tsx scripts/validate-webrtc-stack.ts
```

#### 검증 자동화 통합 스크립트

```bash
# scripts/validate-infra.sh — 검증 1~7 순차 실행
#!/usr/bin/env bash
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'
PASS=0; FAIL=0

check() {
  if eval "$2" &>/dev/null; then
    echo -e "${GREEN}✅ 검증 $1${NC}"
    ((PASS++))
  else
    echo -e "${RED}❌ 검증 $1${NC}"
    ((FAIL++))
  fi
}

echo "=== PART 1 인프라 검증 게이트 ==="

# ★ 번호 매핑: 문서의 "검증 N"과 스크립트의 check 번호 일치시킴
#    검증 5(Trickle ICE)는 수동 검증이므로 스크립트에서 건너뜀
check "1: coturn STUN"  "turnutils_stunclient -p 3478 127.0.0.1 2>&1 | grep -i 'success'"
check "2: coturn TURN"  "bash -c 'TURN_USER=\$(node -e \"const c=require(\\\"crypto\\\");const t=Math.floor(Date.now()/1000)+86400;const u=t+\\\":\\\"+\\\"test\\\";console.log(u+\\\" \\\"+c.createHmac(\\\"sha1\\\",\\\"local-dev-secret\\\").update(u).digest(\\\"base64\\\"))\"); turnutils_uclient -y -u \$(echo \$TURN_USER|cut -d\" \" -f1) -w \$(echo \$TURN_USER|cut -d\" \" -f2) -p 3478 127.0.0.1 2>&1 | grep -i \"relay\"'"
check "3: 시그널링 테스트" "pnpm --filter @meet/signaling-server test"
check "4: iceServers 포함" "node -e \"const{io}=require('socket.io-client');const s=io('http://localhost:4000',{auth:{displayName:'Test'}});s.emit('room:join',{roomId:'ABC-D23',userId:require('crypto').randomUUID(),displayName:'Test'});s.on('room:joined',d=>{if(!d.iceServers||!d.iceServers.some(x=>x.urls?.includes('turn:')))process.exit(1);s.close();process.exit(0)});setTimeout(()=>process.exit(1),6000)\""
echo "  ⏭️  검증 5 (Trickle ICE): 수동 검증 — 브라우저에서 직접 확인 필요 (스크립트 건너뜀)"
check "6: Nginx HTTPS"  "curl -sk -o /dev/null -w '%{http_code}' https://localhost/ | grep -qE '(200|502)'"
# ★ curl은 WebSocket 핸드셰이크를 완료할 수 없으므로 101 수신 불가.
#    Socket.io-client로 실제 WebSocket 연결을 테스트한다.
check "6-WSS: Nginx WSS" "node -e \"const{io}=require('socket.io-client');const s=io('https://localhost',{rejectUnauthorized:false,transports:['websocket'],auth:{displayName:'test'},timeout:5000});s.on('connect',()=>{console.log('ok');s.close();process.exit(0)});s.on('connect_error',e=>{console.error(e.message);process.exit(1)});setTimeout(()=>process.exit(1),6000)\""

echo ""
echo "=== 결과: ${PASS} 통과, ${FAIL} 실패 ==="
if [ $FAIL -gt 0 ]; then
  echo -e "${RED}게이트 미통과. 실패한 검증을 수정 후 재실행.${NC}"
  exit 1
fi

echo "검증 7: WebRTC P2P 연결 테스트 실행..."
pnpm tsx scripts/validate-webrtc-stack.ts
echo -e "${GREEN}=== 모든 검증 통과 — PART 2 진입 허용 ===${NC}"
```

**이 스크립트가 `exit 0`으로 종료 = PART 2 진입 조건 충족.**

#### Phase 3 구현 체크리스트

- [x] coturn 설치 (Homebrew) + `start-coturn.sh` (`--no-cli` 추가)
- [x] Nginx 설치 (Homebrew) + `start-nginx.sh` (기존 프로세스 중지 후 시작)
- [x] mkcert 인증서 생성 (`setup-mkcert.sh`)
- [x] Nginx `sites/active.conf` → `local.conf` 심볼릭 링크
- [x] `scripts/validate-infra.sh` — 검증 1~6 자동화 (macOS 호환)
- [x] `scripts/validate-webrtc-stack.ts` — 검증 7 Playwright WebRTC P2P
- [x] 루트 `package.json`에 playwright, tsx, socket.io-client devDependency 추가
- [x] 검증 1: coturn STUN 동작 확인 (reflexive addr 수신)
- [x] 검증 2: coturn TURN 릴레이 동작 확인 (relay addr 할당)
- [x] 검증 3: 시그널링 서버 테스트 37개 통과
- [x] 검증 4: room:joined에 iceServers(TURN 포함) 확인
- [x] 검증 6: Nginx HTTPS 502 응답 (SSL 종료 정상)
- [x] 검증 6-WSS: Nginx WSS 프록시 연결 성공
- [x] 검증 7: WebRTC P2P 연결 성립 (2 피어 connected, srflx 후보)

---

## PART 2: 프론트엔드

> **PART 1 인프라 검증 게이트를 100% 통과한 후에만 시작.**

---

### Phase 4: Zustand 스토어

**백엔드 검증 후 첫 번째 프론트엔드 작업. 스토어는 순수 JS — 브라우저 API 없음 → 100% 단위 테스트 가능.**

#### 4-A. Next.js 앱 의존성

```jsonc
// apps/web/package.json
{
  "name": "@meet/web",
  "private": true,
  "scripts": {
    "dev": "next dev --turbopack",
    "build": "next build",
    "test": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@meet/shared": "workspace:*",
    "next": "^15.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zustand": "^5.0.0",
    "immer": "^10.0.0",
    "socket.io-client": "^4.7.0"
  },
  "devDependencies": {
    "@testing-library/react": "^16.0.0",
    "@testing-library/jest-dom": "^6.0.0",
    "@playwright/test": "^1.44.0",
    "@types/react": "^19.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0",
    "jsdom": "^24.0.0"
  }
}
```

#### 4-B. 원격 스트림 관리 전략 (핵심 아키텍처 결정)

```
┌───────────────────────────────────────────────────────────────┐
│  Zustand에 넣을 수 없는 것: MediaStream, RTCPeerConnection    │
│  이유: 직렬화 불가능, proxy 불가, 변경 감지 불가               │
│                                                               │
│  해결: 모듈 레벨 Map + Zustand streamId로 리렌더 트리거        │
└───────────────────────────────────────────────────────────────┘
```

```typescript
// lib/streamRegistry.ts — 모듈 레벨 싱글턴 (Zustand 외부)
// MediaStream은 직렬화 불가능하므로 Zustand에 넣지 않는다.
// 대신 streamId(string)만 Zustand에 저장하고,
// 컴포넌트에서 streamId로 이 레지스트리를 조회한다.

const streams = new Map<string, MediaStream>();

export const streamRegistry = {
  set(streamId: string, stream: MediaStream) { streams.set(streamId, stream); },
  get(streamId: string): MediaStream | undefined { return streams.get(streamId); },
  delete(streamId: string) { streams.delete(streamId); },
  clear() { streams.clear(); },
};

// 사용 흐름:
// 1. pc.ontrack = (e) => {
//      const stream = e.streams[0];
//      streamRegistry.set(stream.id, stream);     // 레지스트리에 저장
//      roomStore.setStreamId(userId, stream.id);   // Zustand에 streamId만 저장 → 리렌더
//    }
// 2. VideoTile 컴포넌트:
//    const streamId = useRoomStore(s => s.peers[userId].streamId);
//    const videoRef = useRef<HTMLVideoElement>(null);
//    useEffect(() => {
//      if (streamId && videoRef.current) {
//        videoRef.current.srcObject = streamRegistry.get(streamId) ?? null;
//      }
//    }, [streamId]);
// 3. 피어 퇴장 시:
//    streamRegistry.delete(streamId);
//    roomStore.removePeer(userId);
```

#### 4-C. 스토어 전체 인터페이스

```typescript
// === roomStore.ts ===
interface PeerInfo {
  userId: string;
  displayName: string;
  connectionState: RTCPeerConnectionState;  // 'new'|'connecting'|'connected'|'disconnected'|'failed'|'closed'
  iceConnectionState: RTCIceConnectionState; // 내부용: ICE 재시작 판단에만 사용. UI의 ConnectionIndicator는 connectionState만 참조.
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;   // 화면공유 중 여부 — media:peer-toggled kind='screenShare'로 수신
  streamId: string | null;  // streamRegistry의 키. 변경 시 VideoTile 리렌더
  isPolite: boolean;       // ★ "이 피어와의 연결에서 **내가** polite 역할"이라는 의미
                           //    (해당 피어가 polite가 아님에 주의)
}
// ★ Participant(Phase 1 서버 응답) → PeerInfo 매핑:
//   Participant 필드(userId, displayName, isAudioEnabled, isVideoEnabled, isPolite)
//   → PeerInfo 초기값으로 복사.
//   joinedAt → PeerInfo에 미포함 (ParticipantList 정렬은 addPeer 순서 사용).
//   PeerInfo 클라이언트 전용 필드: connectionState, iceConnectionState, streamId, isScreenSharing

interface RoomState {
  roomId: string | null;
  myUserId: string | null;
  myDisplayName: string | null;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';
  peers: Record<string, PeerInfo>;  // key: userId
  error: MeetErrorCode | null;
}

interface RoomActions {
  setRoom(roomId: string, myUserId: string, myDisplayName: string): void;
  addPeer(peer: PeerInfo): void;
  removePeer(userId: string): void;
  setStreamId(userId: string, streamId: string | null): void;
  updateConnectionState(userId: string, state: RTCPeerConnectionState): void;
  updateIceConnectionState(userId: string, state: RTCIceConnectionState): void;
  togglePeerMedia(userId: string, kind: 'audio' | 'video' | 'screenShare', enabled: boolean): void;
  setConnectionStatus(status: RoomState['connectionStatus']): void;
  setError(error: MeetErrorCode | null): void;
  reset(): void;
}

// selector 예시 (불필요한 리렌더 방지):
// const peerIds = useRoomStore(s => Object.keys(s.peers));  // VideoGrid
// const peer = useRoomStore(s => s.peers[userId]);           // VideoTile
// const streamId = useRoomStore(s => s.peers[userId]?.streamId); // VideoTile srcObject

// === mediaStore.ts ===
interface MediaState {
  isAudioEnabled: boolean;     // 내 마이크 on/off
  isVideoEnabled: boolean;     // 내 카메라 on/off
  isScreenSharing: boolean;    // 화면공유 중 여부
  localStreamId: string | null; // streamRegistry 키 (내 카메라)
  screenStreamId: string | null; // streamRegistry 키 (화면공유)
  audioDeviceId: string | null;  // 선택된 마이크
  videoDeviceId: string | null;  // 선택된 카메라
  availableDevices: MediaDeviceInfo[];  // 사용 가능 디바이스 목록
  permissionState: 'prompt' | 'granted' | 'denied' | null;
}

interface MediaActions {
  setLocalStream(streamId: string): void;
  toggleAudio(): void;  // track.enabled 토글 + isAudioEnabled 업데이트
  toggleVideo(): void;  // track.enabled 토글 + isVideoEnabled 업데이트
  setScreenSharing(active: boolean, streamId?: string): void;
  setAudioDevice(deviceId: string): void;
  setVideoDevice(deviceId: string): void;
  setAvailableDevices(devices: MediaDeviceInfo[]): void;
  setPermissionState(state: MediaState['permissionState']): void;
  reset(): void;
}

// === chatStore.ts ===
interface ChatMessage {
  id: string;           // crypto.randomUUID()
  userId: string;
  displayName: string;
  content: string;
  timestamp: number;
  isMine: boolean;
}

interface ChatState {
  messages: ChatMessage[];
  unreadCount: number;       // 채팅 패널 닫혀있을 때 증가
  isPanelOpen: boolean;
}

interface ChatActions {
  addMessage(msg: Omit<ChatMessage, 'id'>): void;
  togglePanel(): void;
  resetUnread(): void;
  reset(): void;
}
// ★ chatStore 액션 호출자:
// togglePanel() 호출자: ControlBar 채팅 버튼 onClick
// resetUnread() 호출자: ChatPanel useEffect — isPanelOpen이 true로 변경될 때 호출
// addMessage() 호출자: useSignaling 'chat:message' 수신 핸들러
```

#### 4-D. 테스트

```typescript
// roomStore.test.ts
describe('roomStore', () => {
  beforeEach(() => useRoomStore.setState(initialRoomState));

  it('setRoom: roomId, myUserId, myDisplayName 설정')
  it('addPeer: peers에 새 피어 추가, 초기 connectionState는 "new"')
  it('addPeer: 이미 존재하는 userId는 덮어쓰기')
  it('removePeer: peers에서 제거')
  it('removePeer: 존재하지 않는 userId는 무시 (에러 없음)')
  it('setStreamId: 특정 피어의 streamId 업데이트')
  it('setStreamId: 다른 피어의 상태는 변경되지 않음')
  it('updateConnectionState: 특정 피어만 업데이트')
  it('togglePeerMedia: audio/video 토글 정확히 반영')
  it('togglePeerMedia: screenShare 토글 → PeerInfo.isScreenSharing 업데이트')
  it('setError: 에러 코드 저장, null로 초기화 가능')
  it('reset: 모든 필드 initialState로 복원')
})

// mediaStore.test.ts
describe('mediaStore', () => {
  it('toggleAudio: isAudioEnabled 토글')
  it('toggleVideo: isVideoEnabled 토글')
  it('setScreenSharing(true, streamId): isScreenSharing + screenStreamId 설정')
  it('setScreenSharing(false): isScreenSharing false + screenStreamId null')
  it('setAvailableDevices: 디바이스 목록 저장')
  it('reset: 모든 필드 초기화')
})

// chatStore.test.ts
describe('chatStore', () => {
  it('addMessage: messages 배열에 추가, id 자동 생성')
  it('addMessage: 패널 닫혀있으면 unreadCount 증가')
  it('addMessage: 패널 열려있으면 unreadCount 증가 안 함')
  it('togglePanel: isPanelOpen 토글')
  it('togglePanel(open): unreadCount 0으로 리셋')
  it('reset: 모든 필드 초기화')
})
```

#### 4-E. Toast 스토어

```typescript
// === toastStore.ts ===
type ToastType = 'info' | 'success' | 'warning' | 'error';

interface Toast {
  id: string;           // crypto.randomUUID()
  type: ToastType;
  message: string;
  duration: number;     // ms, 기본 4000
  createdAt: number;
}

interface ToastState {
  toasts: Toast[];      // 최대 5개, FIFO
}

interface ToastActions {
  addToast(type: ToastType, message: string, duration?: number): string; // id 반환
  removeToast(id: string): void;
  reset(): void;
}

// toastStore.test.ts
describe('toastStore', () => {
  it('addToast: toasts 배열에 추가, id 자동 생성')
  it('addToast: 5개 초과 시 가장 오래된 토스트 제거 (FIFO)')
  it('removeToast: id로 특정 토스트 제거')
  it('reset: 모든 토스트 제거')
})
```

#### 4-F. 구현 체크리스트

- [ ] `stores/roomStore.ts` — 12개 테스트 통과 (screenShare 토글 포함)
- [ ] `stores/mediaStore.ts` — 6개 테스트 통과
- [ ] `stores/chatStore.ts` — 6개 테스트 통과
- [ ] `stores/toastStore.ts` — 4개 테스트 통과
- [ ] `lib/streamRegistry.ts` — 모듈 레벨 Map

---

### Phase 5: WebRTC 클라이언트 훅

**PART 1에서 검증된 백엔드 위에 클라이언트 로직을 구축.**

#### 5-A. WebRTC 연결 수립 전체 시퀀스

```
Alice(먼저 입장, impolite)              Server              Bob(나중 입장, polite)
    │                                    │                      │
    │ ── room:join ─────────────────────▶│                      │
    │ ◀── room:joined (participants:[]) ─│                      │
    │     (iceServers 포함)              │                      │
    │                                    │◀── room:join ────────│
    │                                    │──  room:joined ─────▶│
    │                                    │    (participants:[Alice], iceServers)
    │◀── room:peer-joined(Bob) ─────────│    (you.isPolite=true)
    │                                    │                      │
    │ [Alice는 Bob과의 PC 생성]          │                      │
    │ [Alice = impolite (먼저 있었음)]   │  [Bob은 Alice와의 PC 생성]
    │ [Alice가 offer 생성]               │  [Bob = polite (나중 입장)]
    │                                    │                      │
    │ ── webrtc:offer(target:Bob) ──────▶│── webrtc:offer ─────▶│
    │                                    │                      │ [setRemoteDescription]
    │                                    │                      │ [answer 생성]
    │                                    │◀── webrtc:answer ────│
    │◀── webrtc:answer(from:Bob) ───────│                      │
    │ [setRemoteDescription]             │                      │
    │                                    │                      │
    │ ←──────── ICE candidates 교환 (양방향) ──────────→       │
    │                                    │                      │
    │ [connectionState: 'connected']     │  [connectionState: 'connected']
    │                                    │                      │
    │ ── ontrack → streamRegistry.set ──▶│                      │
    │ ── roomStore.setStreamId ─────────▶│                      │
    │    → VideoTile 리렌더             │                      │
```

**Mesh에서 3인 이상일 때**: Alice-Bob, Alice-Charlie, Bob-Charlie 각각 독립 PC 생성.
N명이면 각 피어는 (N-1)개의 RTCPeerConnection을 유지한다.

#### 5-B. PeerConnectionRef 설계

```typescript
// ★ PeerConnectionRef는 RTCPeerConnection(브라우저 전용 전역 타입)을 포함하므로
//    @meet/shared가 아닌 apps/web/src/types/peerConnection.ts에 정의한다.
//    shared에 넣으면 signaling-server(Node.js) 빌드 시 RTCPeerConnection 타입이 없어 실패.
// apps/web/src/types/peerConnection.ts
interface PeerConnectionRef {
  pc: RTCPeerConnection;
  remoteUserId: string;
  iceCandidateBuffer: RTCIceCandidateInit[]; // remoteDescription 설정 전 버퍼링
  makingOffer: boolean;                       // Perfect Negotiation: offer 생성 중
  ignoreOffer: boolean;                       // Perfect Negotiation: 충돌 offer 무시 플래그
  isSettingRemoteAnswerPending: boolean;      // answer 설정 중 (glare 판단용)
  isPolite: boolean;       // true = rollback 담당 (나중 입장자)
  restartAttempts: number; // ICE 재시도 카운터
  hasRemoteDescription: boolean; // ICE 버퍼 drain 시점 판단
}

// useRef로 관리 (Zustand 금지 — mutable 객체)
const peerRefs = useRef<Map<string, PeerConnectionRef>>(new Map());
```

#### 5-C. Perfect Negotiation 알고리즘 (MDN 기반, 구현 전 확정)

```typescript
// hooks/usePeerConnection.ts 핵심 로직

// ★ offer 생성 트리거: negotiationneeded 이벤트
pc.onnegotiationneeded = async () => {
  try {
    ref.makingOffer = true;
    await pc.setLocalDescription();  // 자동 offer 생성
    socket.emit('webrtc:offer', {
      roomId: roomStore.getState().roomId!,
      targetUserId: ref.remoteUserId,
      sdp: pc.localDescription!,
    });
  } finally {
    ref.makingOffer = false;
  }
};

// ★ offer 수신 처리 (Perfect Negotiation 핵심)
async function handleOffer(sdp: RTCSessionDescriptionInit) {
  const offerCollision = ref.makingOffer || pc.signalingState !== 'stable';

  ref.ignoreOffer = !ref.isPolite && offerCollision;
  if (ref.ignoreOffer) return;  // impolite는 충돌 offer 무시

  // polite 피어: 충돌 시 자신의 offer를 rollback하고 상대 offer 수용
  await pc.setRemoteDescription(sdp);
  ref.hasRemoteDescription = true;
  drainIceCandidateBuffer(ref);  // 버퍼된 ICE candidates 적용

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('webrtc:answer', {
    roomId: roomStore.getState().roomId!,
    targetUserId: ref.remoteUserId,
    sdp: pc.localDescription!,
  });
}

// ★ answer 수신 처리
async function handleAnswer(sdp: RTCSessionDescriptionInit) {
  await pc.setRemoteDescription(sdp);
  ref.hasRemoteDescription = true;
  drainIceCandidateBuffer(ref);
}

// ★ ICE candidate 수신 (버퍼링 + 적용)
async function handleIceCandidate(candidate: RTCIceCandidateInit) {
  if (!ref.hasRemoteDescription) {
    // remoteDescription이 아직 설정되지 않았으면 버퍼에 저장
    ref.iceCandidateBuffer.push(candidate);
    return;
  }
  await pc.addIceCandidate(candidate);
}

// ★ 버퍼 drain
function drainIceCandidateBuffer(ref: PeerConnectionRef) {
  for (const candidate of ref.iceCandidateBuffer) {
    ref.pc.addIceCandidate(candidate).catch(() => {});
  }
  ref.iceCandidateBuffer = [];
}
```

#### 5-D. 재연결 전략

```
┌──────────────────────────────────────────────────────────────┐
│ 레이어별 재연결 책임 분리                                      │
├──────────────────────────────────────────────────────────────┤
│ 1. Socket.io 재연결: 라이브러리 내장 (자동)                    │
│    reconnection: true, reconnectionAttempts: 5               │
│    reconnectionDelay: 1000 (exponential backoff 자동)        │
│                                                              │
│ 2. ICE 재시작: pc.restartIce() (최대 3회)                    │
│    트리거: iceConnectionState === 'failed'                    │
│                                                              │
│ 3. 전체 재입장: Socket 재연결 성공 시                          │
│    socket.on('reconnect') → room:join 재전송                 │
│    서버가 새 participants + iceServers 응답                   │
│    기존 PeerConnection 모두 닫고 새로 생성                    │
└──────────────────────────────────────────────────────────────┘
```

```typescript
// hooks/useSocket.ts — 재연결 흐름

// ★ useSocket 훅 인터페이스
interface UseSocketOptions {
  displayName: string;
  onReconnect?: () => void;  // 재연결 성공 시 콜백 (useWebRTC가 PC 정리 + 재입장 주입)
}
interface UseSocketReturn {
  socket: Socket<ServerToClientEvents, ClientToServerEvents> | null;
  isConnected: boolean; // 내부용. 컴포넌트는 roomStore.connectionStatus 구독.
}
function useSocket({ displayName, onReconnect }: UseSocketOptions): UseSocketReturn {
  // ...
}

// ★ SIGNALING_URL = NEXT_PUBLIC_SIGNALING_URL (예: "https://localhost")
// Socket.io 클라이언트는 자동으로 /socket.io/ path를 추가하므로,
// URL에 /socket.io를 포함시키면 이중 path (/socket.io/socket.io/) 오류 발생.
// Nginx는 location /socket.io/ 로 프록시하면 됨.
const socket = io(SIGNALING_URL, {
  auth: { displayName },
  reconnection: true,
  reconnectionAttempts: SOCKET_RECONNECT_MAX,   // 5회
  reconnectionDelay: SOCKET_RECONNECT_DELAY,     // 1초 시작
  reconnectionDelayMax: 5000,
  transports: ['websocket'],  // polling fallback 비활성 (성능)
});

socket.on('connect', () => {
  roomStore.setConnectionStatus('connected');
});

socket.on('disconnect', (reason) => {
  roomStore.setConnectionStatus('disconnected');
  // 'io server disconnect'이면 서버가 강제 종료한 것 → 재연결 시도 안 함
  // 그 외 (transport close, ping timeout)는 자동 재연결
});

// ★ reconnect 이벤트에서 peerRefs 접근이 필요하지만,
//    peerRefs는 usePeerConnection 훅에 있으므로 useSocket에서 직접 접근 불가.
//    해결: useSocket은 콜백만 호출하고, PC 정리는 useWebRTC가 담당.
socket.on('reconnect', () => {
  roomStore.setConnectionStatus('connected');
  // onReconnect 콜백 호출 → useWebRTC가 PC 정리 + 재입장 처리
  onReconnect?.();
});

// useWebRTC.ts에서:
// const onReconnect = useCallback(() => {
//   // peerRefs 정리 (usePeerConnection의 cleanupAll)
//   cleanupAllPeers();
//   // ★ cleanupAllPeers 내부 순서:
//   //   1. peerRefs 순회 → 각 PC.close()
//   //   2. streamRegistry에서 해당 피어의 스트림 삭제
//   //   3. roomStore.removeAllPeers() (UI 일괄 정리)
//   //   4. peerRefs.current.clear()
//   // 재입장
//   const { roomId, myUserId, myDisplayName } = roomStore.getState();
//   if (roomId && myUserId && myDisplayName) {
//     socket.emit('room:join', { roomId, userId: myUserId, displayName: myDisplayName });
//   }
// }, []);

socket.on('reconnect_failed', () => {
  roomStore.setConnectionStatus('error');
  roomStore.setError(MeetErrorCode.CONNECTION_FAILED);
});
```

#### 5-E. Polite/Impolite 역할 결정 (클라이언트 측)

```typescript
// room:joined 수신 시 (내가 새로 입장):
// - 기존 참가자들과 PC 생성 시: 내가 polite, 기존 피어가 impolite
// - 이유: 서버가 나에게 isPolite: true를 보냈으므로

// room:peer-joined 수신 시 (새 피어가 입장):
// - 새 피어와 PC 생성 시: 내가 impolite, 새 피어가 polite
// - 이유: 내가 먼저 있었으므로. 서버가 새 피어에게 isPolite: true를 보냄

// ★ Glare 처리:
// polite 피어도 addTrack → negotiationneeded → offer 발생.
// 기존 피어(impolite)도 동시에 offer를 보내므로 offer 충돌(glare) 발생 가능.
// Perfect Negotiation(5-C)이 이를 처리: polite는 자신의 offer를 rollback하고 상대 offer를 수용.

// → 구현 코드: 5-K. useSignaling 이벤트 핸들러 상세 참조
```

#### 5-F. useWebRTC 공개 인터페이스

```typescript
interface UseWebRTCReturn {
  // Zustand store에서 구독 (컴포넌트에서 직접 useRoomStore 사용 권장)
  connectionStatus: RoomState['connectionStatus'];

  // 액션
  joinRoom(roomId: string, displayName: string): void;
  leaveRoom(): void;
  toggleMute(): void;
  toggleVideo(): void;
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
  sendMessage(content: string): void;
}

// sendMessage 내부 구현:
// 1. content.trim() → 빈 문자열이면 무시 (return)
// 2. content.length > MESSAGE_MAX_LENGTH 이면 잘라내기 또는 무시
// 3. CHAT_RATE_LIMIT_MS 쿨다운 체크 (클라이언트 측 — 서버 레이트리밋과 동기화)
//    → 쿨다운 중이면 무시 (UI에서 버튼 비활성화로 표시)
// 4. socket.emit('chat:message', { roomId, content: content.trim(), timestamp: Date.now() })
// ★ 로컬 chatStore에 직접 추가하지 않음 — 서버가 발신자 포함 브로드캐스트하므로
//    chat:message 수신 핸들러에서 isMine 판별하여 일관되게 추가.
//    이 방식의 장점: 서버 타임스탬프 기준 메시지 순서 보장.

// useWebRTC 는 다른 훅들을 조합하는 오케스트레이터:
// - useSocket: 소켓 연결/재연결
// - useLocalMedia: getUserMedia, 트랙 관리
// - useSignaling: 소켓 이벤트 ↔ WebRTC 액션 매핑
// - usePeerConnection: PC 생성/관리/Perfect Negotiation
// - useScreenShare: replaceTrack 흐름
```

#### 5-G. 테스트 목록

```typescript
describe('usePeerConnection (DI 패턴)', () => {
  // RTCPeerConnection을 팩토리로 주입 → 모킹 가능
  it('creates PC with provided iceServers config')
  it('adds local tracks to PC on creation')
  it('buffers ICE candidates before remoteDescription is set')
  it('drains ICE buffer after setRemoteDescription(answer)')
  it('drains ICE buffer after setRemoteDescription(offer)')
  it('polite peer: rollback + accept on offer collision')
  it('impolite peer: ignore colliding offer')
  it('applies H.264 codec preference via setCodecPreferences')
  it('sets maxBitrate=8Mbps and degradationPreference=maintain-resolution')
  it('ICE failed → restartIce (최대 ICE_RESTART_MAX=3회)')
  it('ICE failed 3회 초과 → roomStore.updateConnectionState("failed")')
  it('pc.ontrack → streamRegistry.set + roomStore.setStreamId')
  it('closes RTCPeerConnection on cleanup — no memory leak')
  it('replaceTrack on all senders when screen share starts')
  it('restores camera track on screen share stop')
})

describe('useSocket', () => {
  it('connects to SIGNALING_URL with auth.displayName')
  it('reconnect 시 room:join 재전송')
  it('reconnect_failed 시 error 상태 설정')
  it('disconnect 시 connectionStatus "disconnected"')
})

describe('useLocalMedia', () => {
  it('getUserMedia with 1080p constraints')
  it('저장: streamRegistry.set + mediaStore.setLocalStream')
  it('toggleAudio: track.enabled 토글')
  it('toggleVideo: track.enabled 토글')
  it('cleanup: 모든 track.stop() 호출')
})

describe('useSignaling', () => {
  it('room:peer-left → removePeer + streamRegistry 정리 + toast')
  it('media:peer-toggled → togglePeerMedia 호출')
  it('media:peer-toggled kind=screenShare → toast 표시')
  it('chat:message → chatStore.addMessage (isMine 정확히 계산)')
  it('chat:message 패널 닫힘 + 타인 → toast 표시')
  it('error ROOM_FULL → roomStore.setError(ROOM_FULL)')
  it('room:joined → iceServersRef에 iceServers 캐싱')
})
```

#### 5-H. useLocalMedia 인터페이스

```typescript
// hooks/useLocalMedia.ts

// ★ peerRefs 주입: useWebRTC가 useLocalMedia에 peerRefs를 전달.
//    switchAudioDevice/switchVideoDevice에서 sender.replaceTrack에 필요.
interface UseLocalMediaOptions {
  peerRefs: React.MutableRefObject<Map<string, PeerConnectionRef>>;
}
// function useLocalMedia({ peerRefs }: UseLocalMediaOptions): UseLocalMediaReturn

interface UseLocalMediaReturn {
  localStream: MediaStream | null;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  startMedia(constraints?: MediaStreamConstraints): Promise<void>; // 기본 constraints는 5-I 핵심 구현 패턴의 mediaConstraints 참조
  // startMedia 내부: getUserMedia → streamRegistry.set(stream.id, stream) → mediaStore.setLocalStream(stream.id)
  toggleAudio(): void;   // track.enabled 토글 + mediaStore.setAudioEnabled
  toggleVideo(): void;   // track.enabled 토글 + mediaStore.setVideoEnabled
  switchAudioDevice(deviceId: string): Promise<void>; // 새 getUserMedia → replaceTrack
  switchVideoDevice(deviceId: string): Promise<void>; // 새 getUserMedia → replaceTrack
  // switchAudioDevice/switchVideoDevice 흐름:
  //   새 deviceId로 getUserMedia → 기존 track.stop() →
  //   peerRefs 순회 sender.replaceTrack(newTrack) →
  //   streamRegistry 업데이트 → mediaStore.setAudioDevice/setVideoDevice
  stopMedia(): void;     // 모든 track.stop() + streamRegistry 정리
  // stopMedia() 호출 시점:
  //   1. useWebRTC.leaveRoom() 내부
  //   2. RoomPage unmount useEffect cleanup
}
```

#### 5-I. useScreenShare 인터페이스 + 핵심 흐름

```typescript
// hooks/useScreenShare.ts
interface UseScreenShareReturn {
  isScreenSharing: boolean; // 훅 내부 편의 반환. 컴포넌트는 mediaStore.isScreenSharing 직접 구독.
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
}

// 핵심 흐름:
// 1. getDisplayMedia({ video: true }) 호출
// 2. 성공 → screenTrack 획득
// 3. peerRefs 순회 → 각 PC의 video sender에 replaceTrack(screenTrack)
// 4. mediaStore.setScreenSharing(true, screenStream.id)
// 5. ★ socket.emit('media:toggle', { roomId, kind: 'screenShare', enabled: true })
//    → 다른 참가자에게 화면공유 시작 알림
// 6. screenTrack.onended = () => stopScreenShare() (사용자가 브라우저 UI로 중단)
// 7. stopScreenShare: peerRefs 순회 → replaceTrack(cameraTrack) 복원
// 8. screenStream.getTracks().forEach(t => t.stop())
// 9. mediaStore.setScreenSharing(false)
// 10. socket.emit('media:toggle', { roomId, kind: 'screenShare', enabled: false })

// ★ 의존성: peerRefs(useRef<Map>)는 useWebRTC에서 주입받거나
//    useScreenShare({ peerRefs, localStream }) 형태로 전달
```

#### 5-J. useSignaling 이벤트 핸들러 상세

```typescript
// hooks/useSignaling.ts
// Socket ↔ WebRTC 브릿지: 6개 ServerToClientEvents 핸들러를 등록하고
// roomStore/chatStore/toastStore/streamRegistry를 업데이트한다.

// --- UseSignalingOptions 인터페이스 ---
interface UseSignalingOptions {
  socket: Socket;
  peerRefs: React.MutableRefObject<Map<string, PeerRef>>;
  createPeerConnection: (userId: string, opts: { isPolite: boolean; iceServers: RTCIceServer[] }) => PeerRef;
  addLocalTracksToPC: (pc: RTCPeerConnection) => void;
  cleanupPeer: (userId: string) => void;
  cleanupAllPeers: () => void;
  iceServersRef: React.MutableRefObject<RTCIceServer[]>;
  // iceServersRef는 useWebRTC 내부 useRef. room:joined에서 저장, room:peer-joined에서 재사용.
}

// --- 1. room:joined 핸들러 ---
socket.on('room:joined', (data) => {
  roomStore.setRoom(data.roomId, data.userId, data.displayName);
  roomStore.setConnectionStatus('connected');

  // iceServers 캐싱
  iceServersRef.current = data.iceServers;

  // 기존 피어들과 PC 생성 — 내가 polite
  for (const peer of data.participants) {
    roomStore.addPeer({
      userId: peer.userId,
      displayName: peer.displayName,
      connectionState: 'new',
      iceConnectionState: 'new',
      isAudioEnabled: peer.isAudioEnabled,
      isVideoEnabled: peer.isVideoEnabled,
      isScreenSharing: false,
      streamId: null,
      isPolite: true,
    });
    const ref = createPeerConnection(peer.userId, { isPolite: true, iceServers: data.iceServers });
    addLocalTracksToPC(ref.pc);
  }
});

// --- 2. room:peer-joined 핸들러 ---
socket.on('room:peer-joined', (data) => {
  const { participant } = data;
  roomStore.addPeer({
    userId: participant.userId,
    displayName: participant.displayName,
    connectionState: 'new',
    iceConnectionState: 'new',
    isAudioEnabled: participant.isAudioEnabled,
    isVideoEnabled: participant.isVideoEnabled,
    isScreenSharing: false,
    streamId: null,
    isPolite: false,
  });
  // cachedIceServers → iceServersRef.current 사용
  const ref = createPeerConnection(participant.userId, {
    isPolite: false,
    iceServers: iceServersRef.current,
  });
  addLocalTracksToPC(ref.pc);

  toastStore.addToast({
    type: 'info',
    message: `${participant.displayName}님이 입장했습니다`,
  });
});

// --- 3. room:peer-left 핸들러 ---
socket.on('room:peer-left', (data) => {
  const peer = roomStore.getState().peers[data.userId];
  const displayName = peer?.displayName ?? data.userId;

  // PC 정리 + 리모트 스트림 정리
  cleanupPeer(data.userId);
  // streamRegistry에서 제거
  if (peer?.streamId) {
    streamRegistry.delete(peer.streamId);
  }
  // roomStore에서 피어 제거
  roomStore.removePeer(data.userId);

  toastStore.addToast({
    type: 'info',
    message: `${displayName}님이 퇴장했습니다`,
  });
});

// --- 4. media:peer-toggled 핸들러 ---
socket.on('media:peer-toggled', (data) => {
  roomStore.togglePeerMedia(data.userId, data.kind, data.enabled);

  // screenShare 시작/종료 시 toast
  if (data.kind === 'screenShare') {
    const peer = roomStore.getState().peers[data.userId];
    const displayName = peer?.displayName ?? data.userId;
    toastStore.addToast({
      type: 'info',
      message: data.enabled
        ? `${displayName}님이 화면을 공유합니다`
        : `${displayName}님이 화면 공유를 종료했습니다`,
    });
  }
});

// --- 5. chat:message 수신 핸들러 ---
socket.on('chat:message', (data) => {
  const isMine = data.userId === roomStore.getState().myUserId;
  chatStore.addMessage({
    userId: data.userId,
    displayName: data.displayName,
    content: data.content,
    timestamp: data.timestamp,
    isMine,
  });

  // 패널 닫힘 + 타인 메시지일 때만 toast
  if (!isMine && !chatStore.getState().isPanelOpen) {
    toastStore.addToast({
      type: 'info',
      message: `${data.displayName}: ${data.content.slice(0, 30)}${data.content.length > 30 ? '...' : ''}`,
    });
  }
});

// --- 6. error 핸들러 ---
socket.on('error', (data) => {
  // 서버 에러(ROOM_FULL, INVALID_ROOM_CODE 등) 수신
  // RoomPage 상태 머신이 roomStore.error 변경을 감지하여 phase를 'error'로 전환
  roomStore.setError(data.code);
});

// --- iceServers 캐싱 전략 ---
// iceServersRef는 useWebRTC 내부 useRef<RTCIceServer[]>로 선언.
// room:joined에서 서버가 보낸 iceServers를 저장.
// room:peer-joined에서 새 PC 생성 시 iceServersRef.current를 재사용.
// 24시간 TTL이나 회의가 그 이상 지속되지 않으므로 갱신 불필요.

// --- Toast 통합 경로 ---
// useSignaling, useSocket, usePeerConnection이 toastStore를 직접 import.
// toastStore는 모듈 레벨 싱글턴이므로 훅 외부에서도 접근 가능.
// 예: import { toastStore } from '@/stores/toastStore';

// --- WebRTC 시그널링 이벤트 (offer/answer/ice) ---
// webrtc:offer, webrtc:answer, webrtc:ice 핸들러는 useSignaling이 아닌
// usePeerConnection (Phase 5-C)에서 처리한다.
// 이유: Perfect Negotiation 로직과 PC 상태가 밀접하게 결합되어 있으므로
// PC 훅 내부에서 직접 소켓 이벤트를 수신하는 것이 응집도가 높다.
// 즉, 전체 ServerToClientEvents 9개 중:
//   useSignaling: 6개 (room:joined/peer-joined/peer-left, media:peer-toggled, chat:message, error)
//   usePeerConnection: 3개 (webrtc:offer/answer/ice)
```

#### 5-K. 구현 순서 (각 단계에서 테스트 통과 후 다음)

- [ ] `lib/socket.ts` — SSR 안전 싱글턴 (`typeof window` 체크)
- [ ] `lib/webrtc.ts` — RTCPeerConnection 팩토리 + H.264 코덱 우선
- [ ] `hooks/useSocket.ts` — 소켓 연결/재연결/재입장
- [ ] `hooks/useLocalMedia.ts` — 1080p, 사용자 제스처 전용, track 관리
- [ ] `hooks/usePeerConnection.ts` — Perfect Negotiation + ICE 버퍼 + 스트림 관리
- [ ] `hooks/useSignaling.ts` — 6개 ServerToClientEvents 핸들러 + iceServers 캐싱 + toast 연동
- [ ] `hooks/useScreenShare.ts` — replaceTrack 흐름
- [ ] `hooks/useWebRTC.ts` — 전체 오케스트레이션
- [ ] `hooks/useConnectionStats.ts` — 연결 품질 모니터링 (선택)

**참고: `/api/turn-credentials` API Route는 삭제됨.**
ICE 서버 정보는 시그널링 서버가 `room:joined` 이벤트에서 직접 전달한다.

#### 5-L. 핵심 구현 패턴

```typescript
// VBR + 해상도 유지
async function applyBitrateSettings(pc: RTCPeerConnection) {
  const sender = pc.getSenders().find(s => s.track?.kind === 'video');
  if (!sender) return;
  const params = sender.getParameters();
  if (!params.encodings.length) params.encodings = [{}];
  params.encodings[0] = {
    ...params.encodings[0],
    maxBitrate: VIDEO_MAX_BITRATE,        // 8 Mbps 상한
    maxFramerate: 30,
    degradationPreference: 'maintain-resolution',
  };
  await sender.setParameters(params);
}

// ★ 대역폭 적응 전략 (의도적 단순화):
// - maintain-resolution: 네트워크 불량 시 프레임레이트를 먼저 낮춤 (해상도 유지)
// - 8Mbps는 상한값. 실제 전송 비트레이트는 WebRTC 내장 bandwidth estimation이 자동 조절
// - simulcast/SVC 미적용: Mesh P2P에서는 모든 피어에게 동일 스트림 전송하므로 이점 없음
// - 4인 초과 시 품질 저하 예상: 각 PC마다 8Mbps 상한 → 업로드 총합 최대 ~32Mbps (4피어)
//   → RECOMMENDED_MAX=4 권고의 근거. 8인은 네트워크 여유 있을 때만.

// H.264 코덱 우선 (하드웨어 인코더 유도)
function preferH264(pc: RTCPeerConnection) {
  const transceivers = pc.getTransceivers();
  for (const t of transceivers) {
    if (t.sender.track?.kind !== 'video') continue;
    const codecs = RTCRtpSender.getCapabilities('video')?.codecs ?? [];
    const h264 = codecs.filter(c => c.mimeType === 'video/H264');
    const others = codecs.filter(c => c.mimeType !== 'video/H264');
    if (h264.length > 0) {
      t.setCodecPreferences([...h264, ...others]);
    }
  }
}

// 연결 실패 복구
function setupConnectionMonitoring(ref: PeerConnectionRef) {
  const { pc } = ref;
  pc.oniceconnectionstatechange = () => {
    roomStore.updateIceConnectionState(ref.remoteUserId, pc.iceConnectionState);

    if (pc.iceConnectionState === 'failed') {
      if (ref.restartAttempts < ICE_RESTART_MAX) {
        ref.restartAttempts++;
        pc.restartIce();
      } else {
        roomStore.updateConnectionState(ref.remoteUserId, 'failed');
      }
    }
    if (pc.iceConnectionState === 'connected') {
      ref.restartAttempts = 0;  // 성공 시 카운터 리셋
    }
  };

  pc.onconnectionstatechange = () => {
    roomStore.updateConnectionState(ref.remoteUserId, pc.connectionState);
  };

  // 원격 스트림 수신
  pc.ontrack = (event) => {
    const stream = event.streams[0];
    if (stream) {
      streamRegistry.set(stream.id, stream);
      roomStore.setStreamId(ref.remoteUserId, stream.id);
    }
  };
}

// useLocalMedia — getUserMedia constraints
const mediaConstraints: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  video: {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
    facingMode: 'user',
  },
};
// ★ iOS 규칙: getUserMedia는 반드시 사용자 제스처(클릭) 핸들러 안에서만 호출
// JoinForm의 "입장" 버튼 클릭 → getUserMedia → 성공 시 방 입장
```

#### 5-M. 에러 처리 전략

```typescript
// ★ 에러 처리 원칙:
// 1. getUserMedia 실패 → store + UI (사용자에게 피드백 필수)
// 2. SDP/ICE 실패 → 로그만 (WebRTC 자동복구에 위임)
// 3. getDisplayMedia 취소 → 무시 (사용자 의도)

// --- useLocalMedia.startMedia 에러 처리 ---
async function startMedia(constraints?: MediaStreamConstraints) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints ?? mediaConstraints);
    // ... 정상 처리
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      mediaStore.setPermissionState('denied');
      roomStore.setError(MeetErrorCode.PERMISSION_DENIED);
    } else {
      console.error('[useLocalMedia] getUserMedia failed:', err);
      mediaStore.setPermissionState('denied');
      roomStore.setError(MeetErrorCode.PERMISSION_DENIED);
    }
  }
}

// --- Perfect Negotiation 보강 (5-C 핸들러에 try-catch 추가) ---
// onnegotiationneeded:
//   try { ... setLocalDescription + emit } catch(e) { console.error('[PN] negotiation failed:', e); }
//   → 자동 재시도 불필요: 다음 negotiationneeded가 자연 발생
//
// handleOffer:
//   try { ... setRemoteDescription + setLocalDescription + emit answer }
//   catch(e) { console.error('[PN] handleOffer failed:', e); /* 무시 — 상대가 재전송 */ }
//
// handleAnswer:
//   try { ... setRemoteDescription }
//   catch(e) { console.error('[PN] handleAnswer failed:', e); }
//
// handleIceCandidate:
//   try { ... addIceCandidate }
//   catch(e) { console.warn('[PN] addIceCandidate failed:', e); /* 무시 — ICE는 best-effort */ }

// --- useScreenShare.startScreenShare 에러 처리 ---
async function startScreenShare() {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    // ... 정상 처리
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      // 사용자가 화면 공유를 취소함 — 무시
      return;
    }
    // 기타 에러: toast로 알림
    console.error('[useScreenShare] getDisplayMedia failed:', err);
    toastStore.addToast({ type: 'error', message: '화면 공유를 시작할 수 없습니다.' });
  }
}
```

---

### Phase 6: UI 컴포넌트 & UX 시스템

**검증된 훅 위에 UI를 조립. 컴포넌트는 훅의 인터페이스를 소비할 뿐.**
**원칙: 프론트엔드 UI/UX는 백엔드 인프라 시스템의 연장선 — 모든 UI 요소는 Phase 4 스토어 필드, Phase 5 훅 반환값, Phase 1 소켓 이벤트에 추적 가능해야 한다.**

#### 6-A. 디자인 시스템 / Tailwind 테마

```css
/* app/globals.css — Tailwind CSS 4 다크 퍼스트 비디오 앱 테마 */
@import "tailwindcss";

@theme {
  /* === Surface (다크 퍼스트 — 비디오 앱은 어두운 배경 필수) === */
  --color-surface-primary: #0f0f0f;     /* 전체 배경 */
  --color-surface-secondary: #1a1a1a;   /* 카드, 패널 */
  --color-surface-tertiary: #262626;    /* 입력 필드, 호버 */

  /* === Accent === */
  --color-accent-blue: #3b82f6;         /* 주요 액션 (입장, 화면공유) */
  --color-accent-green: #22c55e;        /* 연결됨, 성공 */
  --color-accent-red: #ef4444;          /* 퇴장, 에러, 미디어 OFF 경고 */
  --color-accent-yellow: #eab308;       /* 경고, 연결 불안정 */

  /* === Text === */
  --color-text-primary: #f5f5f5;        /* 기본 텍스트 */
  --color-text-secondary: #a3a3a3;      /* 보조 텍스트 */
  --color-text-tertiary: #737373;       /* 비활성, 힌트 */

  /* === Border === */
  --color-border-default: #333333;
  --color-border-focus: #3b82f6;

  /* === Connection Quality (← PeerInfo.connectionState 직접 매핑) === */
  --color-conn-good: #22c55e;           /* connected */
  --color-conn-warning: #eab308;        /* connecting, new */
  --color-conn-bad: #ef4444;            /* disconnected, failed */
  --color-conn-connecting: #737373;     /* new (pulse 애니메이션) */

  /* === Border Radius === */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-full: 9999px;

  /* === Shadow === */
  --shadow-sm: 0 1px 2px rgb(0 0 0 / 0.3);
  --shadow-md: 0 4px 12px rgb(0 0 0 / 0.4);
}
```

```
타이포그래피: system font stack
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  크기: xs(12px) sm(14px) base(16px) lg(18px) xl(20px) 2xl(24px)

아이콘: lucide-react
  ┌──────────────────┬──────────────────────┐
  │ 용도             │ lucide 아이콘         │
  ├──────────────────┼──────────────────────┤
  │ 마이크 ON        │ Mic                  │
  │ 마이크 OFF       │ MicOff               │
  │ 카메라 ON        │ Video                │
  │ 카메라 OFF       │ VideoOff             │
  │ 화면공유         │ Monitor              │
  │ 채팅             │ MessageSquare        │
  │ 참가자 목록      │ Users                │
  │ 퇴장             │ PhoneOff             │
  │ 설정/디바이스    │ Settings             │
  │ 닫기             │ X                    │
  │ 전송             │ Send                 │
  │ 스피너           │ Loader2 (animate-spin)│
  └──────────────────┴──────────────────────┘
  아이콘 크기: IconButton 내부 20px, badge 내부 16px
```

#### 6-B. 반응형 디자인 시스템

```
브레이크포인트 (Tailwind CSS 4 기본값 활용):
  base: <640px  (모바일)
  sm:   ≥640px  (가로 모바일, 소형 태블릿)
  md:   ≥768px  (태블릿)
  lg:   ≥1024px (데스크톱)
```

```
컴포넌트별 반응형 동작:
┌─────────────────┬──────────────────────────┬────────────────────────────┐
│ 컴포넌트        │ 모바일 (base)            │ 데스크톱 (lg+)             │
├─────────────────┼──────────────────────────┼────────────────────────────┤
│ VideoGrid       │ grid-cols-1 sm:cols-2    │ getGridClass(count) 적용   │
│ ControlBar      │ fixed bottom-0 full-width│ centered floating, gap-2   │
│ ChatPanel       │ 전체 오버레이 (z-40)     │ 우측 320px 사이드 패널     │
│ ParticipantList │ 전체 오버레이            │ 드롭다운 팝오버            │
│ JoinForm        │ full-width, p-4          │ max-w-md mx-auto           │
│ Toast           │ bottom-4 center          │ top-4 right-4              │
└─────────────────┴──────────────────────────┴────────────────────────────┘
```

```
터치 타겟: 최소 44×44px (Apple HIG)
  — ControlBar 버튼, ChatInput 전송 버튼, ParticipantList 항목 모두 적용
  — Tailwind: min-w-11 min-h-11 (44px = 2.75rem = 11 단위)

Safe area (모바일 하단 제스처 바):
  ControlBar: pb-[env(safe-area-inset-bottom)]
  supports: @supports (padding-bottom: env(safe-area-inset-bottom))
```

```
모바일 레이아웃:
┌─────────────────────┐
│  VideoGrid          │
│  ┌───────────────┐  │
│  │   1명 풀스크린 │  │
│  │   or 2명 세로  │  │
│  └───────────────┘  │
│                     │
│  ControlBar (fixed) │
│  [🎤][📷][📺][💬][📞]│
│  safe-area-bottom   │
└─────────────────────┘

데스크톱 레이아웃:
┌──────────────────────────────────────────────┐
│  VideoGrid (flex-1)              │ ChatPanel │
│  ┌──────┬──────┐                 │  (320px)  │
│  │ Alice│ Bob  │                 │  토글 시  │
│  ├──────┼──────┤                 │  표시     │
│  │Carol │ 나   │                 │           │
│  └──────┴──────┘                 │           │
│                                  │           │
│  ControlBar (centered floating)  │           │
└──────────────────────────────────────────────┘
```

```typescript
// VideoGrid 반응형 className 패턴:
// 모바일에서는 항상 1~2열, 데스크톱에서만 getGridClass 적용
const gridClassName = `grid gap-2 h-full grid-cols-1 sm:grid-cols-2 lg:${getGridClass(count)}`;
```

#### 6-C. 컴포넌트 아키텍처 & 데이터 흐름

```
컴포넌트 트리:
app/layout.tsx
├── ToastContainer                          ← toastStore.toasts
├── app/page.tsx (HomePage)
│   └── 방 코드 입력 / 새 회의 생성
│
└── app/room/[roomId]/page.tsx (Server)
    └── RoomPage (Client)                   ← roomStore.connectionStatus
        │
        ├── [preview] JoinForm              ← mediaStore.permissionState
        │   └── DevicePreview               ← mediaStore.localStreamId, availableDevices
        │
        ├── [joining] Spinner + "연결 중..."
        │
        ├── [connected]
        │   ├── VideoGrid                   ← roomStore.peers (Object.keys)
        │   │   ├── LocalVideo              ← mediaStore.localStreamId
        │   │   └── VideoTile × N           ← roomStore.peers[userId]
        │   │       ├── ConnectionIndicator ← peer.connectionState
        │   │       └── Avatar (fallback)   ← peer.displayName
        │   │
        │   ├── ScreenShareBanner           ← mediaStore.isScreenSharing
        │   │
        │   ├── ControlBar                  ← mediaStore + roomStore.peers
        │   │   ├── IconButton × 6          (audio/video/screen/chat/participants/leave)
        │   │   └── ParticipantList         ← roomStore.peers
        │   │
        │   └── ChatPanel                   ← chatStore.messages, isPanelOpen
        │       └── ChatInput
        │
        └── [error]
            ├── PermissionsDenied
            ├── RoomFull
            └── ConnectionFailed
```

```
데이터 흐름 매핑 테이블:
┌─────────────────────┬──────────────────────────────┬──────────────────────────┐
│ 컴포넌트            │ Store Selector               │ Hook 반환값              │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ RoomPage            │ roomStore.connectionStatus   │ useWebRTC.joinRoom       │
│                     │ roomStore.error              │ useWebRTC.leaveRoom      │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ JoinForm            │ mediaStore.permissionState   │ useLocalMedia.startMedia  │
│                     │                              │ useWebRTC.joinRoom       │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ DevicePreview       │ mediaStore.localStreamId     │ useLocalMedia.switchAudio│
│                     │ mediaStore.availableDevices   │ useLocalMedia.switchVideo│
│                     │ mediaStore.audioDeviceId     │                          │
│                     │ mediaStore.videoDeviceId     │                          │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ VideoGrid           │ Object.keys(roomStore.peers) │ (없음 — 순수 렌더)      │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ VideoTile           │ roomStore.peers[userId]      │ (없음 — streamRegistry)  │
│                     │   .streamId, .displayName    │                          │
│                     │   .connectionState           │                          │
│                     │   .isAudioEnabled            │                          │
│                     │   .isScreenSharing           │                          │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ LocalVideo          │ mediaStore.localStreamId     │ (없음 — streamRegistry)  │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ ControlBar          │ mediaStore.isAudioEnabled    │ useWebRTC.toggleMute     │
│                     │ mediaStore.isVideoEnabled    │ useWebRTC.toggleVideo    │
│                     │ mediaStore.isScreenSharing   │ useWebRTC.startScreenShare│
│                     │                              │ useWebRTC.stopScreenShare│
│                     │ chatStore.unreadCount        │ useWebRTC.leaveRoom      │
│                     │ chatStore.isPanelOpen        │                          │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ ChatPanel           │ chatStore.messages           │ useWebRTC.sendMessage    │
│                     │ chatStore.isPanelOpen        │                          │
│                     │ chatStore.unreadCount        │                          │
│                     │ roomStore.myUserId           │                          │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ ParticipantList     │ roomStore.peers              │ (없음 — 순수 렌더)      │
│                     │ roomStore.myUserId           │                          │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ ConnectionIndicator │ peer.connectionState         │ (없음 — props only)      │
├─────────────────────┼──────────────────────────────┼──────────────────────────┤
│ ToastContainer      │ toastStore.toasts            │ (없음 — 순수 렌더)      │
└─────────────────────┴──────────────────────────────┴──────────────────────────┘

리렌더 최적화:
  — 각 컴포넌트는 필요한 필드만 selector로 구독
  — VideoTile: s => s.peers[userId] (다른 피어 변경 시 리렌더 없음)
  — VideoGrid: s => Object.keys(s.peers) (참가자 수 변경 시만 리렌더)
  — ControlBar: 개별 미디어 상태만 구독 (peers 변경 무관)

★ 훅 사용 원칙:
  — 컴포넌트는 useWebRTC의 공개 인터페이스만 사용.
  — 하위 훅(useLocalMedia, useSocket, useScreenShare)을 직접 호출하지 않음.
  — 예외: DevicePreview만 useLocalMedia.switchAudioDevice/switchVideoDevice 직접 호출
    (디바이스 전환은 WebRTC 시그널링과 무관한 로컬 작업이므로).
```

#### 6-D. 페이지 라우팅 & 사용자 흐름

```
┌──────────────────────────────────────────────────────────┐
│ / (홈)                                                    │
│ ┌────────────────────────────┐                           │
│ │  방 코드 입력 [______]     │                           │
│ │  또는                      │                           │
│ │  [새 회의 시작] 버튼        │                           │
│ │    → generateRoomCode()   │                           │
│ │    → /room/[roomId] 이동  │                           │
│ └────────────────────────────┘                           │
└──────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────┐
│ /room/[roomId] (방 페이지)                                │
│                                                          │
│ [상태 1: 미입장 — JoinForm 표시]                          │
│ ┌─────────────────────────────┐                          │
│ │  닉네임: [______]           │                          │
│ │  [카메라 미리보기] 버튼 (iOS) │  ← getUserMedia 1차 호출 │
│ │    또는 자동 호출 (데스크톱)   │                        │
│ │  DevicePreview (스트림 있으면 표시, 없으면 플레이스홀더) │
│ │  [입장] 버튼                │                          │
│ │    → 스트림 이미 있으면 바로 room:join                  │
│ │    → 스트림 없으면 getUserMedia → room:join             │
│ └─────────────────────────────┘                          │
│                                                          │
│ ★ iOS Safari 규칙: getUserMedia는 반드시 사용자 제스처    │
│   (클릭/탭) 핸들러 안에서만 호출 가능.                    │
│   데스크톱: JoinForm 마운트 시 자동 호출 (제스처 불필요).  │
│   iOS: "카메라 미리보기" 버튼 클릭 시 호출.               │
│   스트림 미획득 상태의 DevicePreview: 검은 화면 + 안내 텍스트│
│                                                          │
│ [상태 2: 입장 완료 — RoomPage 표시]                       │
│ ┌─────────────────────────────────────────┐              │
│ │  VideoGrid (참가자 비디오)               │              │
│ │  ┌─────┬─────┐                          │              │
│ │  │Alice│ Bob │  ← 2명: 2열              │              │
│ │  └─────┴─────┘                          │              │
│ │  ControlBar [음소거][카메라][화면공유][채팅][퇴장]│      │
│ │  ChatPanel (토글)                        │              │
│ └─────────────────────────────────────────┘              │
│                                                          │
│ [상태 3: 에러]                                           │
│   PermissionsDenied / RoomFull / ConnectionFailed         │
└──────────────────────────────────────────────────────────┘
```

```typescript
// === HomePage (app/page.tsx) ===

// ★ 방 코드 생성/검증은 @meet/shared에서 import (로컬 재정의 금지)
import { generateRoomCode, roomCodeSchema } from '@meet/shared';
// generateRoomCode() → "ABC-D23" (하이픈 포함 7자, ROOM_CODE_CHARSET만 사용)
// roomCodeSchema → /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/ (0/O/1/I 제외)

// HomePage 동작:
// 1. "새 회의 시작" 클릭 → generateRoomCode() → router.push(`/room/${code}`)
// 2. 방 코드 입력 → roomCodeSchema 검증 → router.push(`/room/${code}`)
// 3. URL 직접 접속: /room/ABC-D23 → roomId 파라미터로 사용

// === RoomPage 상태 머신 (app/room/[roomId]/page.tsx) ===

// Server Component: roomId 파라미터 추출, roomCodeSchema 검증 (@meet/shared에서 import)
// Client Component: <RoomPage roomId={roomId} /> 렌더

// RoomPageState — discriminated union
type RoomPageState =
  | { phase: 'preview' }                              // JoinForm + DevicePreview 표시
  | { phase: 'joining' }                              // 스피너, room:joined 대기
  | { phase: 'connected' }                            // VideoGrid + ControlBar + ChatPanel
  | { phase: 'error'; code: MeetErrorCode };          // 에러 컴포넌트

// 전체 전환:
//   preview → (입장 클릭) → joining → (room:joined) → connected
//                                   → (10초 타임아웃) → error(CONNECTION_FAILED)
//   preview → (getUserMedia 거부) → error(PERMISSION_DENIED)
//   joining → (서버 error 이벤트 ROOM_FULL) → error(ROOM_FULL)
//   error   → (다시 시도 클릭) → preview    ← 역전환
//
// 에러 감지 메커니즘:
//   RoomPage는 roomStore.error를 useEffect로 감시:
//   useEffect(() => {
//     const error = roomStore.getState().error;
//     if (error) setPhase({ phase: 'error', code: error });
//   }, [roomStore.error 구독]);
//
// 에러 복귀:
//   에러 컴포넌트의 onRetry → roomStore.setError(null) + setPhase({ phase: 'preview' })

// joining 타임아웃:
const JOIN_TIMEOUT_MS = 10_000;
// useEffect에서 setTimeout 설정, room:joined 수신 시 clearTimeout
// 타임아웃 발생 시: setPhase({ phase: 'error', code: 'CONNECTION_FAILED' })

// unmount cleanup:
// useEffect cleanup → leaveRoom() 호출
// 브라우저 탭 닫기/이동 시 자동 퇴장
```

#### 6-E. JoinForm & DevicePreview

```typescript
// === JoinForm ===

interface JoinFormProps {
  roomId: string;
  onJoin: (displayName: string) => void;  // 입장 성공 콜백
}

// JoinForm 내부 상태
type JoinFormState =
  | 'idle'                    // 초기 상태
  | 'validating'              // displayName 검증 중
  | 'requesting-permission'   // getUserMedia 호출 중 (스피너)
  | 'joining';                // room:join 전송 완료, 응답 대기 중

// displayName 검증 (Phase 2의 displayNameSchema 재사용)
const displayNameSchema = z.string()
  .min(1, '닉네임을 입력해주세요')
  .max(50, '닉네임은 50자 이하여야 합니다')
  .regex(/^[^\s].*[^\s]$|^[^\s]$/, '앞뒤 공백은 허용되지 않습니다');

// iOS vs Desktop 미디어 권한 흐름:
//
// Desktop:
//   JoinForm 마운트 → useEffect → startMedia() → 스트림 획득
//   [닉네임 입력] → [입장] 클릭 → room:join 전송
//
// iOS Safari:
//   JoinForm 마운트 → 스트림 없음 (제스처 필요)
//   [카메라 미리보기] 클릭 → startMedia() → 스트림 획득
//   [닉네임 입력] → [입장] 클릭 → room:join 전송
//
//   ★ iOS에서는 getUserMedia가 반드시 사용자 제스처 안에서 호출되어야 함
//   ★ 스트림 미획득 시 DevicePreview: 검은 화면 + "카메라 미리보기를 클릭하세요"
```

```typescript
// === DevicePreview ===

interface DevicePreviewProps {
  className?: string;
}

// DevicePreview 내부 구조:
// 1. 비디오 미리보기 (localStreamId → streamRegistry → <video srcObject>)
// 2. 오디오 레벨 미터
// 3. 디바이스 선택 드롭다운 (마이크, 카메라)

// 오디오 레벨 미터 구현:
//   const audioContext = new AudioContext();
//   const analyser = audioContext.createAnalyser();
//   const source = audioContext.createMediaStreamSource(stream);
//   source.connect(analyser);
//   analyser.fftSize = 256;
//   const dataArray = new Uint8Array(analyser.frequencyBinCount);
//
//   function updateLevel() {
//     analyser.getByteFrequencyData(dataArray);
//     const average = dataArray.reduce((a, b) => a + b) / dataArray.length;
//     const level = Math.min(average / 128, 1);  // 0~1 정규화
//     setAudioLevel(level);
//     requestAnimationFrame(updateLevel);
//   }
//
//   // 렌더: <div style={{ width: `${audioLevel * 100}%` }} />
//   // 녹색 바, 높이 4px, rounded, transition-none (실시간)

// 디바이스 선택:
//   마이크 드롭다운: mediaStore.availableDevices.filter(d => d.kind === 'audioinput')
//   카메라 드롭다운: mediaStore.availableDevices.filter(d => d.kind === 'videoinput')
//   선택 시: useLocalMedia.switchAudioDevice(deviceId) / switchVideoDevice(deviceId)

// DevicePreview 폴백 상태:
// 1. 스트림 있음, 비디오 ON  → 카메라 미리보기 표시
// 2. 스트림 있음, 비디오 OFF → Avatar + "카메라가 꺼져 있습니다"
// 3. 스트림 없음 (iOS)       → 어두운 배경 + "카메라 미리보기를 클릭하세요"
// 4. 권한 거부               → 어두운 배경 + "카메라 권한이 필요합니다"
```

#### 6-F. VideoGrid & 레이아웃 시스템

```typescript
// components/room/VideoGrid.tsx
// 참가자 수에 따라 CSS Grid 레이아웃 자동 변경

function getGridClass(count: number): string {
  // count는 본인 포함 전체 참가자 수
  if (count <= 1) return 'grid-cols-1';                          // 1명: 전체화면
  if (count === 2) return 'grid-cols-2';                          // 2명: 2열
  if (count <= 4) return 'grid-cols-2 grid-rows-2';              // 3-4명: 2×2
  if (count <= 6) return 'grid-cols-3 grid-rows-2';              // 5-6명: 3×2
  return 'grid-cols-3 grid-rows-3';                               // 7-9명: 3×3
}

// 반응형 className:
// 모바일은 항상 1~2열, 데스크톱에서만 getGridClass 적용
// <div className={`grid gap-2 h-full grid-cols-1 sm:grid-cols-2 lg:${getGridClass(count)}`}>
//   <LocalVideo />  {/* transform: scaleX(-1) — 거울 효과 */}
//   {peerIds.map(id => <VideoTile key={id} userId={id} />)}
// </div>

interface VideoGridProps {
  className?: string;
}
// 내부에서 selector 사용:
//   const peerIds = useRoomStore(s => Object.keys(s.peers));
//   const isAnyScreenSharing = useRoomStore(s =>
//     Object.values(s.peers).some(p => p.isScreenSharing)
//   );
//   const myScreenSharing = useMediaStore(s => s.isScreenSharing);
```

```
화면공유 시 발표자 레이아웃:
┌──────────────────────────────────────────┐
│  Screen Share (주 화면, 4/5 높이)         │
│  ┌────────────────────────────────────┐  │
│  │                                    │  │
│  │  화면 공유 콘텐츠                   │  │
│  │  "Screen - {displayName}"          │  │
│  │                                    │  │
│  └────────────────────────────────────┘  │
│                                          │
│  참가자 썸네일 (1/5 높이, 가로 스크롤)    │
│  ┌─────┬─────┬─────┬─────┐             │
│  │ 나  │Alice│ Bob │Carol│             │
│  └─────┴─────┴─────┴─────┘             │
└──────────────────────────────────────────┘

전환 로직:
  if (isAnyScreenSharing || myScreenSharing) {
    // 발표자 레이아웃: 화면공유 상단, 참가자 하단 가로
    return 'presenter' layout;
  }
  // 기본: grid layout
```

#### 6-G. VideoTile & LocalVideo

```typescript
// === VideoTile ===

interface VideoTileProps {
  userId: string;
}

// 내부에서 selector로 데이터 파생:
//   const peer = useRoomStore(s => s.peers[userId]);
//   const { displayName, connectionState, isAudioEnabled, isVideoEnabled, streamId, isScreenSharing } = peer;
//   const stream = streamId ? streamRegistry.get(streamId) : null;

// 시각적 상태:
//
// 1. 재생 중 (streamId 존재 + 비디오 ON):
// ┌────────────────────────┐
// │  ▶ Video               │
// │                   [🟢] │ ← ConnectionIndicator (우상)
// │                        │
// │                   [🔇] │ ← muted badge (우하, isAudioEnabled=false일 때)
// │  displayName      ─────│ ← displayName (좌하)
// └────────────────────────┘
//
// 2. Avatar 폴백 (streamId null 또는 비디오 OFF):
// ┌────────────────────────┐
// │         [🟢]           │
// │    ┌──────────┐        │
// │    │    A     │        │ ← Avatar (displayName 첫 글자)
// │    └──────────┘   [🔇] │
// │  Alice           ──────│
// └────────────────────────┘
//
// 3. 연결 중 (connectionState = 'new' | 'connecting'):
// ┌────────────────────────┐
// │         [⚫ pulse]     │
// │    ┌──────────┐        │
// │    │  Spinner │        │ ← 연결 중 스피너
// │    └──────────┘        │
// │  연결 중...       ──────│
// └────────────────────────┘

// <video> 요소 필수 속성:
//   autoPlay — 자동 재생
//   playsInline — iOS Safari 전체화면 방지 (필수)
//   srcObject 연결: useEffect → videoRef.current.srcObject = stream;

// ★ VideoTile srcObject 연결 (필수 useEffect):
const videoRef = useRef<HTMLVideoElement>(null);
const streamId = useRoomStore(s => s.peers[userId]?.streamId);

useEffect(() => {
  const video = videoRef.current;
  if (!video) return;
  const stream = streamId ? streamRegistry.get(streamId) : null;
  video.srcObject = stream ?? null;
}, [streamId]);

// === LocalVideo ===

interface LocalVideoProps {
  className?: string;
}

// LocalVideo 특이사항:
//   1. transform: scaleX(-1) — 거울 모드 (사용자가 자연스럽게 느끼도록)
//   2. muted={true} — 자기 목소리 에코 방지 (필수)
//   3. "나" 라벨 표시 (displayName 대신)
//   데이터: mediaStore.localStreamId → streamRegistry → <video srcObject>

// ★ LocalVideo srcObject 연결 (동일 패턴):
// const videoRef = useRef<HTMLVideoElement>(null);
// const localStreamId = useMediaStore(s => s.localStreamId);
//
// useEffect(() => {
//   const video = videoRef.current;
//   if (!video) return;
//   const stream = localStreamId ? streamRegistry.get(localStreamId) : null;
//   video.srcObject = stream ?? null;
// }, [localStreamId]);
```

#### 6-H. ControlBar

```typescript
interface ControlBarProps {
  className?: string;
}

// 스토어 selector + 훅 액션 매핑:
//   const isAudioEnabled = useMediaStore(s => s.isAudioEnabled);
//   const isVideoEnabled = useMediaStore(s => s.isVideoEnabled);
//   const isScreenSharing = useMediaStore(s => s.isScreenSharing);
//   const isPanelOpen = useChatStore(s => s.isPanelOpen);
//   const unreadCount = useChatStore(s => s.unreadCount);
//   const peerCount = useRoomStore(s => Object.keys(s.peers).length);
```

```
6개 버튼 상태 테이블:
┌────────────┬──────────┬────────────────┬───────────────────┬──────────────────────┐
│ 버튼       │ ON 아이콘│ OFF 아이콘      │ OFF일 때 스타일   │ 숨김 조건            │
├────────────┼──────────┼────────────────┼───────────────────┼──────────────────────┤
│ 마이크     │ Mic      │ MicOff         │ bg-accent-red     │ 없음                 │
│ 카메라     │ Video    │ VideoOff       │ bg-accent-red     │ 없음                 │
│ 화면공유   │ Monitor  │ Monitor        │ bg-accent-blue    │ iOS (!supportsScreen)│
│ 채팅       │ Message  │ MessageSquare  │ (없음)            │ 없음                 │
│ 참가자     │ Users    │ Users          │ (없음)            │ 없음                 │
│ 퇴장       │ PhoneOff │ PhoneOff       │ bg-accent-red     │ 없음                 │
└────────────┴──────────┴────────────────┴───────────────────┴──────────────────────┘

특수 규칙:
  — audio/video OFF일 때: bg-accent-red + text-white (빨간 배경 경고)
  — 화면공유 ON일 때: bg-accent-blue + text-white
  — 채팅 unreadCount > 0: 빨간 badge(count) 표시
  — 참가자 버튼: badge(peerCount + 1) 항상 표시

툴팁 텍스트:
  마이크: "음소거" / "음소거 해제"
  카메라: "카메라 끄기" / "카메라 켜기"
  화면공유: "화면 공유 시작" / "화면 공유 중지"
  채팅: "채팅 열기" / "채팅 닫기"
  참가자: "참가자 목록"
  퇴장: "회의 나가기"

반응형:
  모바일: fixed bottom-0 inset-x-0 bg-surface-secondary p-2
          flex justify-around, safe-area-bottom 패딩
  데스크톱: absolute bottom-6 left-1/2 -translate-x-1/2
            bg-surface-secondary/80 backdrop-blur rounded-lg p-2 gap-2
```

#### 6-I. ChatPanel

```typescript
interface ChatPanelProps {
  className?: string;
}

// 레이아웃:
//   데스크톱: 우측 320px 사이드 패널, border-l border-border-default
//   모바일: fixed inset-0 z-40 bg-surface-primary (전체 오버레이)
//   열기/닫기: chatStore.isPanelOpen (ControlBar 채팅 버튼으로 토글)
//   닫기: X 버튼 + Escape 키

// 메시지 렌더링:
//   — 발신자 그룹화: 연속 같은 userId → displayName 한 번만 표시
//   — 시간: HH:mm 형식 (Intl.DateTimeFormat)
//   — 내 메시지: 우측 정렬, bg-accent-blue/20, rounded-lg
//   — 타인 메시지: 좌측 정렬, bg-surface-tertiary, rounded-lg
//   — MESSAGE_MAX_LENGTH = 500 (ChatInput에서 제한)

// 자동 스크롤:
//   — 새 메시지 수신 시: 스크롤이 하단 근처(100px 이내)이면 자동 스크롤
//   — 스크롤이 위에 있으면: "새 메시지 ↓" 버튼 표시
//   — 버튼 클릭 → scrollTo({ bottom: 0, behavior: 'smooth' })

// ChatInput:
//   — Enter 키: 메시지 전송 (Shift+Enter: 줄바꿈)
//   — 빈 메시지: 전송 버튼 비활성화
//   — CHAT_RATE_LIMIT_MS = 500 (0.5초 쿨다운, shared/constants.ts 기준)
//     → 쿨다운 중 전송 버튼 비활성화 + 쿨다운 표시
//   — emit('chat:message', { roomId, content, timestamp: Date.now() })
```

#### 6-J. ParticipantList

```typescript
interface ParticipantListProps {
  isOpen: boolean;
  onClose: () => void;
}

// ControlBar 참가자 버튼에서 드롭다운/팝오버로 열림
// 데스크톱: 위로 팝오버 (ControlBar 위쪽)
// 모바일: 전체 오버레이

// 각 행 구조:
// ┌─────────────────────────────────────────────┐
// │ [A] Alice (나)              [🎤] [📷] [🟢] │
// │ [B] Bob                     [🔇] [📷] [🟡] │
// │ [C] Carol                   [🎤] [📹] [🔴] │
// └─────────────────────────────────────────────┘
//
// Avatar: displayName 첫 글자 + 결정적 색상
// displayName: 본인이면 "(나)" 접미사
// Mic/Video 아이콘: 활성 = 기본색, 비활성 = text-tertiary + 취소선
// ConnectionIndicator: 8px dot

// 정렬:
//   1. 본인 항상 최상단
//   2. 나머지: joinedAt 오름차순 (먼저 입장한 사람이 위)
//   (★ 참고: 현재 PeerInfo에 joinedAt 없음 → addPeer 순서로 대체 가능,
//    또는 필요 시 Phase 4에 joinedAt 추가. 현재는 peers 순서 유지)
```

#### 6-K. 에러 컴포넌트

```typescript
// === 공통 에러 레이아웃 ===
// 중앙 정렬, max-w-md
// 아이콘 (64px) + 제목 (xl) + 설명 (base, text-secondary) + 액션 버튼

// === PermissionsDenied ===
interface PermissionsDeniedProps {
  onRetry: () => void;     // getUserMedia 재시도
}
// 메시지: "카메라/마이크 권한이 필요합니다"
// 브라우저별 안내:
//   Chrome: "주소 표시줄 왼쪽의 🔒 아이콘 → 사이트 설정 → 카메라/마이크 허용"
//   Safari: "설정 → Safari → 카메라/마이크 → 허용"
//   기타: "브라우저 설정에서 카메라/마이크 권한을 허용해주세요"
// 버튼: [다시 시도] (accent-blue)

// === RoomFull ===
interface RoomFullProps {
  maxParticipants: number;  // MAX_PARTICIPANTS (Phase 2)
}
// 메시지: "방이 가득 찼습니다 (최대 {maxParticipants}명)"
// 버튼: [홈으로 돌아가기] → router.push('/')

// === ConnectionFailed ===
interface ConnectionFailedProps {
  onRetry: () => void;     // 재연결 시도
}
// 메시지: "연결에 실패했습니다"
// 설명: "네트워크 상태를 확인하고 다시 시도해주세요"
// 버튼: [다시 시도] (accent-blue) + [홈으로] (surface-tertiary)

// === MeetErrorCode → 컴포넌트 매핑 ===
// function getErrorComponent(code: MeetErrorCode) {
//   switch (code) {
//     case 'PERMISSION_DENIED': return <PermissionsDenied />;
//     case 'ROOM_FULL':         return <RoomFull />;
//     case 'CONNECTION_FAILED': return <ConnectionFailed />;
//     default:                  return <ConnectionFailed />;  // 폴백
//   }
// }
```

#### 6-L. Toast / 알림 시스템

```typescript
// === ToastContainer ===
// 위치: fixed top-4 right-4 z-50 (데스크톱) / fixed bottom-16 inset-x-4 z-50 (모바일)
// 최대 5개 표시, 초과 시 오래된 것부터 제거 (toastStore FIFO)

// 개별 Toast 렌더링:
// ┌──────────────────────────────────────┐
// │ [●] 참가자가 입장했습니다        [×] │
// └──────────────────────────────────────┘
//
// 타입별 좌측 dot 색상:
//   info: accent-blue
//   success: accent-green
//   warning: accent-yellow
//   error: accent-red
//
// 자동 제거: duration(기본 4000ms) 후 removeToast(id)
//   → useEffect + setTimeout
// 수동 닫기: × 버튼 클릭
```

```
이벤트 → 토스트 매핑 테이블 (인프라 이벤트 → UI 표면화):
┌──────────────────────────┬──────────┬──────────────────────────────────┐
│ 이벤트                   │ 타입     │ 메시지                           │
├──────────────────────────┼──────────┼──────────────────────────────────┤
│ room:peer-joined         │ info     │ "{displayName}님이 입장했습니다" │
│ room:peer-left           │ info     │ "{displayName}님이 퇴장했습니다" │
│ socket disconnected      │ warning  │ "연결이 끊어졌습니다. 재연결 중…"│
│ socket reconnected       │ success  │ "다시 연결되었습니다"             │
│ ICE restart 발생         │ warning  │ "연결을 복구하는 중…"            │
│ ICE restart 성공         │ success  │ "연결이 복구되었습니다"           │
│ getUserMedia 에러        │ error    │ "카메라/마이크 접근 실패"        │
│ 화면공유 시작 (타인)     │ info     │ "{displayName}님이 화면을 공유 중"│
│ 화면공유 종료 (타인)     │ info     │ "{displayName}님이 화면 공유 중지"│
│ 채팅 메시지 (패널 닫힘)  │ info     │ "{displayName}: {content 미리보기}" │
└──────────────────────────┴──────────┴──────────────────────────────────┘

이벤트 소스 추적:
  room:peer-joined   → Phase 1 ServerToClientEvents → useSignaling에서 addToast
  socket disconnected → Phase 5 useSocket onDisconnect → addToast
  ICE restart         → Phase 5 usePeerConnection iceRestart → addToast
```

#### 6-M. 연결 품질 표시기

```typescript
interface ConnectionIndicatorProps {
  connectionState: RTCPeerConnectionState;
}

// 연결 상태 → 품질 등급 매핑
type ConnectionQuality = 'good' | 'warning' | 'bad' | 'connecting';

function getConnectionQuality(state: RTCPeerConnectionState): ConnectionQuality {
  switch (state) {
    case 'connected':     return 'good';
    case 'new':
    case 'connecting':    return 'connecting';
    case 'disconnected':  return 'warning';
    case 'failed':
    case 'closed':        return 'bad';
  }
}

// 시각적 표현:
//   good:       8px dot, bg-conn-good (#22c55e)
//   warning:    8px dot, bg-conn-warning (#eab308)
//   bad:        8px dot, bg-conn-bad (#ef4444)
//   connecting: 8px dot, bg-conn-connecting (#737373) + animate-pulse

// 접근성:
//   role="status"
//   aria-label="연결 상태: {quality에 따른 한국어 텍스트}"
//     good → "양호", warning → "불안정", bad → "연결 끊김", connecting → "연결 중"
```

#### 6-N. 화면공유 UI 흐름

```
화면공유 전체 흐름 (10단계):

1. 사용자가 ControlBar 화면공유 버튼 클릭
2. useScreenShare.startScreenShare() 호출
3. navigator.mediaDevices.getDisplayMedia() → 브라우저 화면 선택 UI
4. 성공 시: mediaStore.setScreenSharing(true, streamId)
5. replaceTrack으로 모든 PC에 화면공유 트랙 전송
6. emit('media:toggle', { kind: 'screenShare', enabled: true })
7. 다른 참가자: 'media:peer-toggled' 수신 → roomStore.togglePeerMedia(kind='screenShare')
8. VideoGrid: isAnyScreenSharing=true → 발표자 레이아웃으로 전환
9. 화면공유 종료 시 (버튼 클릭 또는 브라우저 "공유 중지"):
   — 원래 카메라 트랙으로 replaceTrack
   — emit('media:toggle', { kind: 'screenShare', enabled: false })
10. VideoGrid: 기본 레이아웃으로 복원

"화면 공유 중" 배너 (본인):
  — 화면 상단 중앙, bg-accent-blue/90 text-white rounded-lg p-2
  — "화면을 공유하고 있습니다 [공유 중지]"
  — ControlBar 위에 표시

다른 참가자 뷰:
  — 화면공유 VideoTile 상단: "Screen - {displayName}" 라벨
  — 발표자 레이아웃에서 메인 영역 차지

iOS:
  — getDisplayMedia 미지원 → 화면공유 버튼 자체를 숨김
  — browserFeatures.supportsScreenShare 체크
```

#### 6-O. 접근성 (a11y)

```
WCAG 2.1 AA 준수 목표:

키보드 내비게이션:
  — Tab 순서: JoinForm 입력 → 버튼 → DevicePreview 컨트롤
    connected 상태: VideoGrid → ControlBar 버튼 (좌→우) → ChatInput
  — Escape: ChatPanel 닫기, ParticipantList 닫기, 모달 닫기
  — Space/Enter: 버튼 활성화 (기본 <button> 동작 유지)
  — ControlBar 내부: 좌우 화살표로 버튼 간 이동 (role="toolbar")

ARIA 속성:
  — VideoGrid:  role="list", aria-label="참가자 비디오"
    VideoTile:  role="listitem", aria-label="{displayName}의 비디오"
  — ControlBar: role="toolbar", aria-label="회의 컨트롤"
    각 버튼:    aria-pressed={isEnabled}, aria-label="{툴팁 텍스트}"
  — ChatPanel:  role="log", aria-live="polite", aria-label="채팅 메시지"
    ChatInput:  aria-label="메시지 입력"
  — ParticipantList: role="list", aria-label="참가자 목록"
  — Toast:      role="alert", aria-live="assertive" (error/warning)
                role="status", aria-live="polite" (info/success)

포커스 관리:
  — preview → connected 전환 시: ControlBar 첫 번째 버튼으로 포커스
  — ChatPanel 열림 시: ChatInput으로 포커스
  — ChatPanel 닫힘 시: ChatPanel 열기 버튼으로 포커스 복원
  — 에러 상태 전환 시: 에러 컴포넌트 제목으로 포커스
  — ParticipantList 열림/닫힘: 동일 패턴

Reduced motion:
  — @media (prefers-reduced-motion: reduce) 시 모든 transition/animation 비활성화
  — ConnectionIndicator animate-pulse → 정적 표시

색상 대비:
  — text-primary (#f5f5f5) on surface-primary (#0f0f0f): 대비율 18.1:1 ✓
  — text-secondary (#a3a3a3) on surface-primary (#0f0f0f): 대비율 8.5:1 ✓
  — accent-red (#ef4444) on surface-secondary (#1a1a1a): 대비율 4.9:1 ✓ (AA)
  — 모든 색상 조합 최소 4.5:1 AA 기준 충족
```

#### 6-P. 애니메이션 & 트랜지션

```css
/* 모든 트랜지션은 CSS only — 외부 애니메이션 라이브러리 사용 안 함 */
```

```
트랜지션 스펙 테이블:
┌──────────────────────────┬───────────────────────┬──────────┬─────────────────┐
│ 대상                     │ property              │ duration │ easing          │
├──────────────────────────┼───────────────────────┼──────────┼─────────────────┤
│ ChatPanel 열기/닫기      │ transform (translateX)│ 200ms    │ ease-out        │
│ ParticipantList 열기     │ opacity, transform    │ 150ms    │ ease-out        │
│ Toast 등장               │ opacity, transform(Y) │ 200ms    │ ease-out        │
│ Toast 퇴장               │ opacity               │ 150ms    │ ease-in         │
│ VideoTile 등장/퇴장      │ opacity, scale        │ 200ms    │ ease-out        │
│ 레이아웃 전환 (grid→발표)│ (CSS Grid 자연 전환)  │ 300ms    │ ease-in-out     │
│ 버튼 hover               │ background-color      │ 100ms    │ ease            │
│ ConnectionIndicator pulse│ opacity               │ 1500ms   │ ease-in-out     │
└──────────────────────────┴───────────────────────┴──────────┴─────────────────┘
```

```css
/* Reduced motion override */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

#### 6-Q. UI 기초 컴포넌트

```typescript
// === Button ===
interface ButtonProps {
  variant: 'primary' | 'secondary' | 'danger' | 'ghost';
  size: 'sm' | 'md' | 'lg';
  isLoading?: boolean;    // true면 Spinner 표시 + disabled
  disabled?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  className?: string;
}

// variant 스타일:
//   primary:   bg-accent-blue text-white hover:bg-accent-blue/90
//   secondary: bg-surface-tertiary text-primary hover:bg-surface-tertiary/80
//   danger:    bg-accent-red text-white hover:bg-accent-red/90
//   ghost:     bg-transparent text-secondary hover:bg-surface-tertiary

// size:
//   sm: px-3 py-1.5 text-sm
//   md: px-4 py-2 text-base
//   lg: px-6 py-3 text-lg

// === IconButton ===
interface IconButtonProps {
  icon: React.ComponentType<{ size?: number }>;  // lucide-react 아이콘
  label: string;             // aria-label (접근성 필수)
  variant: 'default' | 'active' | 'danger';
  badge?: number;            // 0이면 숨김, > 0이면 표시
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

// variant 스타일:
//   default: bg-surface-tertiary text-primary hover:bg-surface-tertiary/80
//   active:  bg-accent-blue text-white
//   danger:  bg-accent-red text-white
// 최소 크기: 44×44px (min-w-11 min-h-11)
// 아이콘 크기: 20px
// badge: absolute -top-1 -right-1, bg-accent-red, text-xs, min-w-5 h-5 rounded-full

// === Avatar ===
interface AvatarProps {
  displayName: string;
  size: 'sm' | 'md' | 'lg';
  className?: string;
}

// displayName 첫 글자 (대문자)
// 결정적 색상: displayName → charCode 합 % 8 → 8색 팔레트
const AVATAR_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899',
] as const;
function getAvatarColor(name: string): string {
  const hash = [...name].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// size:
//   sm: w-8 h-8 text-sm   (32px)
//   md: w-10 h-10 text-base (40px)
//   lg: w-16 h-16 text-xl  (64px)
// rounded-full, flex items-center justify-center, font-semibold text-white

// === Spinner ===
// SVG circle with animate-spin
// 3 sizes: sm(16px), md(24px), lg(32px)
// 색상: currentColor (부모에서 상속)
```

#### 6-R. 테스트

```typescript
// ===== 기존 21개 (보존) =====

describe('VideoTile', () => {
  it('streamId 존재 시: srcObject에 streamRegistry의 MediaStream 설정')
  it('srcObject 사용 — src attribute 아님 (MediaStream은 URL 아님)')
  it('<video> 요소에 playsInline 속성 존재 (iOS 필수)')
  it('<video> 요소에 autoPlay 속성 존재')
  it('streamId null일 때: Avatar 컴포넌트 렌더')
  it('isAudioEnabled=false일 때: muted 뱃지 표시')
  it('connectionState에 따라 ConnectionIndicator 색상 변경')
  it('다른 피어의 상태 변경 시 리렌더 안 됨 (selector 검증)')
})

describe('JoinForm', () => {
  it('닉네임 빈칸 시 입장 버튼 비활성화')
  it('닉네임 50자 초과 시 에러 메시지')
  it('입장 버튼 클릭 시 getUserMedia 호출')
  it('getUserMedia 거부 시 PermissionsDenied 표시')
})

describe('ControlBar', () => {
  it('음소거 버튼 클릭 → toggleMute 호출')
  it('카메라 버튼 클릭 → toggleVideo 호출')
  it('화면공유 버튼 클릭 → startScreenShare 호출')
  it('iOS에서 화면공유 버튼 숨김')
  it('퇴장 버튼 클릭 → leaveRoom + router.push("/")')
})

describe('VideoGrid', () => {
  it('1명 → grid-cols-1')
  it('2명 → grid-cols-2')
  it('4명 → grid-cols-2 grid-rows-2')
  it('6명 → grid-cols-3 grid-rows-2')
})

// ===== 신규 ~45개 =====

describe('DevicePreview', () => {
  it('localStreamId 있으면 video 요소에 srcObject 설정')
  it('localStreamId null이면 폴백 UI 표시 ("카메라 미리보기를 클릭하세요")')
  it('비디오 OFF 상태면 Avatar + "카메라가 꺼져 있습니다" 표시')
  it('오디오 레벨 미터: AnalyserNode → 녹색 바 width 변경')
  it('디바이스 선택 드롭다운: availableDevices audioinput 목록 렌더')
  it('디바이스 변경 시 switchAudioDevice/switchVideoDevice 호출')
})

describe('ChatPanel', () => {
  it('isPanelOpen=true일 때 패널 표시')
  it('isPanelOpen=false일 때 패널 숨김')
  it('메시지 렌더: isMine=true → 우측 정렬')
  it('메시지 렌더: isMine=false → 좌측 정렬 + displayName 표시')
  it('연속 같은 userId 메시지: displayName 한 번만 표시 (그룹화)')
  it('Enter 키 → 메시지 전송 (emit chat:message)')
  it('빈 메시지 → 전송 버튼 비활성화')
  it('CHAT_RATE_LIMIT_MS 이내 재전송 시 버튼 비활성화')
  it('스크롤 하단 → 새 메시지 시 자동 스크롤')
})

describe('ParticipantList', () => {
  it('isOpen=true일 때 목록 표시')
  it('본인이 항상 최상단에 표시되고 "(나)" 접미사')
  it('각 참가자: Avatar + displayName + Mic/Video 아이콘 + ConnectionIndicator')
  it('isOpen=false일 때 목록 숨김')
})

describe('PermissionsDenied', () => {
  it('권한 거부 메시지 + 브라우저별 안내 표시')
  it('[다시 시도] 클릭 → onRetry 콜백 호출')
})

describe('RoomFull', () => {
  it('최대 인원 메시지 표시 (MAX_PARTICIPANTS)')
  it('[홈으로 돌아가기] 클릭 → router.push("/") 호출')
})

describe('ConnectionFailed', () => {
  it('연결 실패 메시지 표시')
  it('[다시 시도] 클릭 → onRetry 콜백 호출')
  it('[홈으로] 클릭 → router.push("/") 호출')
})

describe('Toast', () => {
  it('toastStore.toasts 배열 렌더링')
  it('duration 후 자동 제거 (removeToast 호출)')
  it('닫기 버튼 클릭 → removeToast 호출')
})

describe('ConnectionIndicator', () => {
  it('connected → 녹색 dot')
  it('connecting → 회색 dot + animate-pulse')
  it('disconnected → 노란색 dot')
  it('failed → 빨간색 dot')
  it('role="status" + aria-label 존재')
})

describe('Button', () => {
  it('variant별 스타일 적용 (primary/secondary/danger/ghost)')
  it('isLoading=true → Spinner 표시 + disabled')
  it('size별 패딩/폰트 크기 적용')
})

describe('IconButton', () => {
  it('icon prop으로 전달된 아이콘 렌더')
  it('label → aria-label 속성 설정')
  it('badge > 0일 때 badge 표시')
  it('badge === 0 또는 undefined일 때 badge 숨김')
})

describe('Avatar', () => {
  it('displayName 첫 글자 대문자 표시')
  it('같은 displayName → 항상 같은 색상 (결정적)')
  it('size별 크기 적용 (sm/md/lg)')
})
```

#### 6-S. 구현 체크리스트

```
7단계 구현 순서:

6-1. Foundation (디자인 시스템 + UI 기초):
  - [ ] app/globals.css — @import "tailwindcss"; @theme { 전체 테마 }
  - [ ] lucide-react 패키지 설치
  - [ ] components/ui/Button.tsx — 4 variant × 3 size + isLoading
  - [ ] components/ui/IconButton.tsx — 3 variant + badge + 44×44px
  - [ ] components/ui/Avatar.tsx — 결정적 색상 + 3 size
  - [ ] components/ui/Spinner.tsx — SVG animate-spin, 3 size
  - [ ] components/ui/ConnectionIndicator.tsx — 4단계 dot + pulse
  - [ ] components/ui/Toast.tsx + ToastContainer.tsx — toastStore 연동

6-2. Pages (라우팅):
  - [ ] app/layout.tsx — dark 모드, system font, ToastContainer
  - [ ] app/page.tsx — 홈 (generateRoomCode + roomCodeSchema)
  - [ ] app/room/[roomId]/page.tsx — Server → Client 위임

6-3. Join Flow (입장 흐름):
  - [ ] components/join/DevicePreview.tsx — 미리보기 + 오디오 미터 + 디바이스 선택
  - [ ] components/join/JoinForm.tsx — displayNameSchema + iOS 분기

6-4. Room Core (방 핵심):
  - [ ] components/room/RoomPage.tsx — 상태 머신 (preview/joining/connected/error)
  - [ ] components/room/VideoGrid.tsx — getGridClass + 반응형 + 발표자 레이아웃
  - [ ] components/room/VideoTile.tsx — srcObject + playsInline + overlay
  - [ ] components/room/LocalVideo.tsx — mirror + muted + "나" 라벨
  - [ ] components/room/ControlBar.tsx — 6버튼 + 반응형 + 툴팁
  - [ ] components/room/ChatPanel.tsx — 메시지 렌더 + 자동스크롤 + rate limit
  - [ ] components/room/ParticipantList.tsx — 정렬 + 미디어 상태
  - [ ] components/room/ScreenShareBanner.tsx — "화면 공유 중" + 중지 버튼

6-5. Error States (에러 상태):
  - [ ] components/error/PermissionsDenied.tsx — 브라우저별 안내
  - [ ] components/error/RoomFull.tsx — MAX_PARTICIPANTS 표시
  - [ ] components/error/ConnectionFailed.tsx — 재시도 + 홈으로

6-6. Tests (테스트):
  - [ ] 기존 21개 테스트 통과 (VideoTile 8, JoinForm 4, ControlBar 5, VideoGrid 4)
  - [ ] 신규 ~45개 테스트 통과:
    - DevicePreview 6개
    - ChatPanel 9개
    - ParticipantList 4개
    - PermissionsDenied 2개
    - RoomFull 2개
    - ConnectionFailed 3개
    - Toast 3개
    - ConnectionIndicator 5개
    - Button 3개
    - IconButton 4개
    - Avatar 3개
  - [ ] 총 ~66개 테스트 전체 통과

6-7. Polish (마무리):
  - [ ] 반응형: 모바일/태블릿/데스크톱 레이아웃 확인
  - [ ] safe-area: ControlBar env(safe-area-inset-bottom)
  - [ ] reduced-motion: prefers-reduced-motion 미디어 쿼리 적용
  - [ ] 키보드: Tab 순서, Escape 닫기, role="toolbar"
  - [ ] ARIA: 모든 role, aria-label, aria-pressed, aria-live 적용
  - [ ] 색상 대비: 모든 텍스트 4.5:1 이상 확인
```

---

### Phase 7: E2E 통합 테스트 + 외부 디바이스 검증

#### Playwright 설정

```typescript
// playwright.config.ts
export default defineConfig({
  use: {
    baseURL: 'https://localhost',
    ignoreHTTPSErrors: true, // mkcert 자체 서명 인증서
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    },
    permissions: ['camera', 'microphone'],
  },
});
```

#### E2E 시나리오

```typescript
test('두 참가자가 같은 방에서 화상회의 연결', async ({ browser }) => {
  const [ctx1, ctx2] = await Promise.all([
    browser.newContext({ permissions: ['camera', 'microphone'] }),
    browser.newContext({ permissions: ['camera', 'microphone'] }),
  ]);
  const [page1, page2] = await Promise.all([
    ctx1.newPage(), ctx2.newPage()
  ]);
  await page1.goto('/');
  const roomId = await createRoom(page1);
  await page2.goto(`/room/${roomId}`);
  await expect(page1.locator('[data-testid="remote-video"]')).toBeVisible();
  await expect(page2.locator('[data-testid="remote-video"]')).toBeVisible();
});

test('참가자 퇴장 시 상대방 비디오 타일 제거');
test('채팅 메시지 실시간 전달');
test('음소거 버튼이 오디오 트랙 비활성화');
test('화면공유 시작/종료');
```

#### 외부 디바이스 검증 (라우터 포트포워딩 설정 후)

**라우터 포트포워딩 목록**:
| 포트 | 프로토콜 | 대상 |
|------|--------|------|
| 443 | TCP | MacBook Nginx |
| 3478 | UDP+TCP | MacBook coturn |
| 49152-65535 | UDP | MacBook coturn 릴레이 |

```bash
# 환경변수 외부 접속용으로 전환
NEXT_PUBLIC_COTURN_HOST=mymeet.duckdns.org
COTURN_HOST=mymeet.duckdns.org
NEXT_PUBLIC_SIGNALING_URL=https://mymeet.duckdns.org

# 모바일 LTE 접속 후 chrome://webrtc-internals 에서 확인:
# ICE candidate pair 타입이 'relay'인지 확인 → TURN 정상 동작 증명
```

---

## 전체 구현 순서 요약

```
PART 1 — 인프라 & 백엔드
  Phase 0: 환경 세팅 (brew install coturn nginx mkcert node pnpm certbot)
  Phase 1: 공유 타입 계약 (@meet/shared — tsup 빌드)
      ├── socket.types.ts (ClientToServerEvents, ServerToClientEvents)
      ├── room.types.ts (Participant + isPolite)
      ├── errors.ts, constants.ts, validation.ts (Zod), utils.ts
      └── 테스트 11개 통과
  Phase 2: 시그널링 서버 TDD (@meet/signaling-server)
      ├── RoomManager.ts — 순수 클래스, 테스트 14개
      ├── Socket 핸들러 — room/webrtc/chat/media
      ├── 미들웨어 — auth(displayName), rateLimit, validation
      ├── turnCredentials.ts — room:joined에서 iceServers 직접 전달
      └── 통합 테스트 15개 + 크리덴셜 테스트 5개
  Phase 3: coturn + HTTPS 인프라
      ├── coturn (start-coturn.sh — IP 자동감지)
      ├── mkcert (setup-mkcert.sh → infra/certs/)
      ├── Nginx (nginx.conf + sites/local.conf)
      └── DuckDNS + Let's Encrypt (비대화형 certbot-dns-duckdns)
      │
      ▼
  🔒 인프라 검증 게이트 — scripts/validate-infra.sh
      │  ✅ 1. coturn STUN 응답 (turnutils_stunclient)
      │  ✅ 2. coturn TURN 릴레이 (turnutils_uclient + HMAC)
      │  ✅ 3. 시그널링 서버 테스트 전체 통과 (34개)
      │  ✅ 4. room:joined에 iceServers(STUN+TURN) 포함 확인
      │  ✅ 5. Trickle ICE 툴 srflx + relay (수동)
      │  ✅ 6. Nginx HTTPS 응답 + WSS 소켓 연결 (Socket.io-client)
      │  ✅ 7. Playwright P2P 연결 (인라인 HTML — 프론트엔드 미의존)
      │
      ▼ (validate-infra.sh exit 0 → PART 2 진입)

PART 2 — 프론트엔드
  Phase 4: Zustand 스토어 + 스트림 레지스트리
      ├── roomStore (PeerInfo + connectionState + streamId)
      ├── mediaStore (로컬 미디어 + 디바이스)
      ├── chatStore (메시지 + 미읽음)
      ├── toastStore (경량 알림 — FIFO 5개)
      ├── streamRegistry (모듈 레벨 Map — Zustand 외부)
      └── 테스트 27개 통과 (roomStore 12 + media 6 + chat 6 + toast 4)
  Phase 5: WebRTC 클라이언트 훅
      ├── useSocket (재연결 + 재입장)
      ├── usePeerConnection (Perfect Negotiation + ICE 버퍼)
      ├── useSignaling (Socket ↔ WebRTC 브릿지)
      ├── useLocalMedia (1080p, iOS 제스처)
      ├── useScreenShare (replaceTrack)
      ├── useWebRTC (오케스트레이션)
      └── 테스트: PC 15개 + Socket 4개 + Media 5개 + Signaling 7개
  Phase 6: UI 컴포넌트 & UX 시스템 (19개 섹션)
      ├── 6-A. 디자인 시스템 (다크 퍼스트 Tailwind 테마 + lucide-react)
      ├── 6-B. 반응형 디자인 (base/sm/md/lg + safe-area + 44px 터치)
      ├── 6-C. 컴포넌트 아키텍처 (트리 + 데이터 흐름 매핑 + 리렌더 최적화)
      ├── 6-D. 페이지 라우팅 (RoomPageState 상태 머신 + 10초 타임아웃)
      ├── 6-E. JoinForm + DevicePreview (오디오 미터 + 디바이스 선택)
      ├── 6-F. VideoGrid (getGridClass + 발표자 레이아웃)
      ├── 6-G. VideoTile + LocalVideo (3가지 시각 상태 + 미러링)
      ├── 6-H. ControlBar (6버튼 상태 테이블 + 반응형)
      ├── 6-I. ChatPanel (그룹화 + 자동스크롤 + rate limit)
      ├── 6-J. ParticipantList (정렬 + 미디어 상태 아이콘)
      ├── 6-K. 에러 컴포넌트 (PermissionsDenied, RoomFull, ConnectionFailed)
      ├── 6-L. Toast 알림 (이벤트→토스트 매핑 테이블)
      ├── 6-M. ConnectionIndicator (4단계 + a11y)
      ├── 6-N. 화면공유 UI (10단계 흐름 + 배너)
      ├── 6-O. 접근성 (WCAG 2.1 AA + 키보드 + ARIA + 포커스)
      ├── 6-P. 애니메이션 (CSS only + reduced-motion)
      ├── 6-Q. UI 기초 (Button, IconButton, Avatar, Spinner)
      ├── 6-R. 테스트 66개 (기존 21 + 신규 45)
      └── 6-S. 구현 체크리스트 (7단계)
  Phase 7: E2E 테스트 + 외부 디바이스 검증
      ├── Playwright: 2인 화상회의, 퇴장, 채팅, 음소거, 화면공유
      └── 외부 디바이스: DuckDNS + LTE + chrome://webrtc-internals
```

---

## 환경변수

```bash
# apps/web/.env.local
NEXT_PUBLIC_SIGNALING_URL=https://localhost  # Nginx 경유 WSS

# apps/signaling-server/.env
PORT=4000
CORS_ORIGIN=https://localhost         # Nginx HTTPS origin
TURN_SECRET=local-dev-secret          # HMAC TURN 크리덴셜 생성용
COTURN_HOST=localhost                  # room:joined에서 iceServers 구성용
COTURN_PORT=3478
NODE_ENV=development

# .env.infra (인프라 스크립트용, git에 커밋하지 않음)
DUCKDNS_TOKEN=your-token-here         # DuckDNS API 토큰
DUCKDNS_DOMAIN=mymeet                 # .duckdns.org 앞부분

# 외부 접속 전환 시 (signaling-server .env 수정)
CORS_ORIGIN=https://mymeet.duckdns.org
COTURN_HOST=mymeet.duckdns.org
TURN_SECRET=your-production-secret-here

# 외부 접속 전환 시 (web .env.local 수정)
NEXT_PUBLIC_SIGNALING_URL=https://mymeet.duckdns.org
```

---

## 브라우저 호환성 (iOS Safari)

```typescript
export const browserFeatures = {
  isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent),
  supportsScreenShare: 'getDisplayMedia' in navigator.mediaDevices,
};

// 모든 <video> 요소: playsInline 필수
// getUserMedia: 반드시 버튼 클릭 핸들러에서만 호출
// 화면공유: iOS에서 UI 숨김 처리 (미지원)
```

### 크로스 브라우저 주의사항

| 브라우저 | 이슈 | 대응 |
|----------|------|------|
| Safari (macOS/iOS) | autoplay 정책: 음소거 안 된 video 자동재생 불가 | 원격 `<video>`에 autoPlay playsInline. 오디오는 사용자 인터랙션 후 unmute |
| Safari (iOS) | getDisplayMedia 미지원 (iOS 17+ 부분 지원) | supportsScreenShare 체크 → 미지원 시 버튼 숨김 |
| Firefox | VP8/VP9 선호, H.264 HW 인코더 미보장 | setCodecPreferences는 best-effort. Firefox에서 VP8 fallback 허용 |
| Firefox | addTransceiver 없이 addTrack만 사용 시 코덱 설정 무시 가능 | getTransceivers() 확인 후 setCodecPreferences 적용 |

**설계 결정**: H.264 우선은 Chrome/Safari GPU 하드웨어 인코더 활용 목적. Firefox VP8 fallback은 4인 이하에서 충분.

---

## SFU 업그레이드 경로

**전환 트리거**: 4인 이상 품질 저하, 모바일 배터리/CPU 문제

현재 설계가 마이그레이션을 용이하게 하는 이유:
- Socket.io 이벤트가 P2P-specific하지 않음
- Zustand 스토어 + UI 컴포넌트 재사용 가능
- `usePeerConnection` DI 패턴 → mediasoup-client 팩토리로 교체

---

## 참고 문서

- [MDN: getUserMedia Secure Context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [MDN: Secure Contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)
- [MDN: WebRTC Perfect Negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation)
- [Socket.io v4 TypeScript](https://socket.io/docs/v4/typescript/)
- [Socket.io v4 Testing](https://socket.io/docs/v4/testing/)
- [Next.js 15 Testing (Vitest)](https://nextjs.org/docs/app/guides/testing/vitest)
- [Zustand Testing](https://docs.pmnd.rs/zustand/guides/testing)
- [coturn GitHub](https://github.com/coturn/coturn)
- [coturn Homebrew](https://formulae.brew.sh/formula/coturn)
- [turnutils_stunclient](https://manpages.debian.org/testing/coturn/turnutils_stunclient.1.en.html)
- [turnutils_uclient](https://manpages.debian.org/testing/coturn/turnutils_uclient.1.en.html)
- [WebRTC Trickle ICE Tester](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/)
- [mkcert GitHub](https://github.com/FiloSottile/mkcert)
- [Nginx WebSocket Proxying](https://nginx.org/en/docs/http/websocket.html)
- [RFC 8489 §9.2 TURN Short-Term Credentials](https://www.rfc-editor.org/rfc/rfc8489)
- [Playwright WebRTC Testing](https://playwright.dev/docs/api/class-browser)
- [Tailwind CSS v4](https://tailwindcss.com/docs)
