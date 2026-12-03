// Seconds from the start of a single indication. Each joint arrives at rest before the hold.
export const BOARD_POINT_SECONDS = 4.2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
function ease(t, start, end) {
  const x = clamp((t-start)/(end-start), 0, 1);
  return x*x*x*(10+x*(-15+6*x));
}

export function createBoardPointMotion() {
  const pose = {look:0, body:0, arm:0, yaw:0, pitch:0, tilt:0};
  let time = BOARD_POINT_SECONDS, mode = 'idle', gain = 1, bodyTurn = 0, pitch = 0;
  let releaseTime = 0;
  const release = {...pose};

  function sample() {
    const look = ease(time,.12,.68)*(1-ease(time,3.19,4.05));
    const turn = ease(time,.49,1.48)*(1-ease(time,2.86,3.83));
    pose.look = look;
    pose.body = turn*bodyTurn;
    pose.arm = gain*ease(time,.82,1.75)*(1-ease(time,2.46,3.47));
    // The head finds the diagram first. Its lead naturally decreases as the shoulders catch up.
    pose.yaw = -.30-.13*(1-turn);
    pose.pitch = pitch;
    pose.tilt = .008;
  }
  function seek(seconds) {
    time = clamp(seconds,0,BOARD_POINT_SECONDS);
    mode = 'still';
    sample();
  }
  function aim(turn, headPitch, reach) {
    bodyTurn=turn; pitch=headPitch; gain=reach;
  }
  function play(restart=false) {
    if (!restart && (mode==='playing'||mode==='releasing')) return;
    seek(0);
    mode='playing';
  }
  function cancel() {
    if (mode!=='playing') return;
    Object.assign(release,pose);
    releaseTime=0;mode='releasing';
  }
  function reset() {
    seek(BOARD_POINT_SECONDS);
    mode='idle';
  }
  function update(dt) {
    if (mode==='playing') {
      time=Math.min(BOARD_POINT_SECONDS,time+dt);
      sample();
      if (time===BOARD_POINT_SECONDS) mode='idle';
    } else if (mode==='releasing') {
      releaseTime+=dt;
      pose.arm=release.arm*(1-ease(releaseTime,0,.63));
      pose.body=release.body*(1-ease(releaseTime,.065,.73));
      pose.look=release.look*(1-ease(releaseTime,.10,.80));
      if(releaseTime>=.80)reset();
    }
    return pose;
  }
  return {pose,aim,play,seek,cancel,reset,update,get busy(){return mode==='playing'||mode==='releasing';},get time(){return time;}};
}
