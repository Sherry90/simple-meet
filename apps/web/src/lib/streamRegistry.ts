// 모듈 레벨 싱글턴 (Zustand 외부)
// MediaStream은 직렬화 불가능하므로 Zustand에 넣지 않는다.
// 대신 streamId(string)만 Zustand에 저장하고,
// 컴포넌트에서 streamId로 이 레지스트리를 조회한다.

const streams = new Map<string, MediaStream>();

export const streamRegistry = {
  set(streamId: string, stream: MediaStream) {
    streams.set(streamId, stream);
  },
  get(streamId: string): MediaStream | undefined {
    return streams.get(streamId);
  },
  delete(streamId: string) {
    streams.delete(streamId);
  },
  clear() {
    streams.clear();
  },
};
