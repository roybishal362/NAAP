import type { FittingVoice } from '../lib/fittingVoice.ts';
import type { ListenState } from '../lib/speech.ts';

export interface FittingListener {
  interim(text:string):void;
  final(text:string, uncertain:boolean):void;
}

/** One microphone per open fitting. A panel can receive turns without taking ownership of its audio track. */
export interface FittingChannel {
  microphone():FittingVoice|null;
  remember(text:string):void;
  toggle():Promise<void>;
  subscribe(listener:FittingListener):()=>void;
  state:ListenState;
  transcript:string[];
}
