// Aurora Orrery: a standalone, music-reactive presentation of the Gyroglass model.
#include "Engine.hpp"
#include "MusicCatalog.hpp"
#include "ShowpieceGeometry.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <string>

namespace {
class AuroraOrrery final : public de::Demo {
public:
  de::Config config() const override {
    de::Config c;
    c.title = "Aurora Orrery";
    c.version = "1.1";
    c.binaryName = "aurora_orrery";
    c.defaultBpm = 128.0;
    c.musicFiles = musiccat::playlist();
    c.defaultTrack = 3; // Wireframe Pulse: CC0, 128 BPM, authored for the pulsing wire show.
    c.logoShow = false;
    c.fxAmount = .78f;
    return c;
  }

  std::string usage() const override {
    return "  --mode NAME     aurora|prism|photon (default aurora)\n"
           "  Left/Right      Orbit the camera around the armillary\n"
           "  Up/Down         Adjust orbital speed\n"
           "  M               Cycle Aurora / Prism / Photon Lens GPU modes\n"
           "  R               Re-centre the camera\n"
           "  Q               Quit the Orrery\n";
  }

  bool parseArg(const std::string& arg,int& i,int argc,char** argv) override {
    if(arg!="--mode")return false;
    if(i+1>=argc){std::fprintf(stderr,"--mode requires aurora, prism or photon\n");std::exit(2);}
    const std::string value=argv[++i];
    if(value=="aurora")mode_=0;
    else if(value=="prism")mode_=1;
    else if(value=="photon")mode_=2;
    else {std::fprintf(stderr,"--mode must be aurora, prism or photon (got %s)\n",value.c_str());std::exit(2);}
    return true;
  }

  bool update(const de::FrameInfo& f, const de::Input& input, de::Frame& out) override {
    if (input.pressed(de::Key::Left)) orbit_ -= .14f;
    if (input.pressed(de::Key::Right)) orbit_ += .14f;
    if (input.pressed(de::Key::Up)) speed_ = std::min(1.8f, speed_ + .1f);
    if (input.pressed(de::Key::Down)) speed_ = std::max(.25f, speed_ - .1f);
    if (input.pressed(de::Key::M)) mode_ = (mode_ + 1) % 3;
    if (input.pressed(de::Key::R)) orbit_ = 0.f;
    if (input.pressed(de::Key::Q)) return false;

    const double motionTime = std::max(0.0, f.effectTime) * double(speed_);
    // The Orrery has a compact mesh, so update its articulated rings at 60 Hz
    // for smooth motion. The renderer reuses the immutable GPU buffer between
    // updates and applies the beat ripple in its tessellation shader.
    constexpr double updateHz=60.0;
    const uint64_t tick = uint64_t(std::floor(motionTime * updateHz));
    if (!mesh_ || tick != tick_) {
      const float bass=f.music.active?f.music.bass:0.f;
      mesh_ = std::make_shared<Mesh3>(geo::gyroglassOrrery(float(tick) / float(updateHz),f.beat.pulse,bass));
      tick_ = tick;
    }
    out.retainedMesh = mesh_;
    out.revision = tick_ + 1;
    out.sceneIndex = 75;
    out.scale = 1.08f + .035f * f.sync.pulse;
    out.lineWidth = 1.55f + .4f * f.sync.pulse;
    out.wireStyle = 4 + mode_;
    out.travelers = false;
    // Low-amplitude GPU ribbon deformation swells on detected attacks while
    // preserving the mechanical silhouette between beats.
    out.gpuWave[0] = .012f + .062f * f.beat.pulse;
    out.gpuWave[1] = 2.7f;
    out.gpuWave[2] = .85f * speed_;

    const float yaw = float(motionTime) * .12f + orbit_;
    const float pitch = .16f * std::sin(float(motionTime) * .19f);
    const float cy = std::cos(yaw), sy = std::sin(yaw), cp = std::cos(pitch), sp = std::sin(pitch);
    const float inverse[9] = {cy, 0, -sy, sp * sy, cp, sp * cy, cp * sy, -sp, cp * cy};
    std::copy(inverse, inverse + 9, out.modelTransform);
    static constexpr const char* modes[] = {"AURORA GLASS", "SPECTRAL PRISM", "PHOTON LENS"};
    out.ticker = std::string("AURORA ORRERY  /  ") + modes[mode_] + "  /  SPEED " + std::to_string(int(speed_ * 100.f)) + "%";
    if (!f.musicPath.empty()) out.ticker += "  /  " + musiccat::credit(f.musicPath);
    return true;
  }

private:
  std::shared_ptr<const Mesh3> mesh_;
  uint64_t tick_ = ~uint64_t(0);
  float orbit_ = 0.f;
  float speed_ = 1.f;
  int mode_ = 0;
};
} // namespace

int main(int argc, char** argv) {
  AuroraOrrery demo;
  return de::run(demo, argc, argv);
}
