// Aurora Orrery: a standalone, music-reactive presentation of the Gyroglass model.
#include "Engine.hpp"
#include "MusicCatalog.hpp"
#include "ShowpieceGeometry.hpp"
#include <algorithm>
#include <cmath>
#include <memory>
#include <string>

namespace {
class AuroraOrrery final : public de::Demo {
public:
  de::Config config() const override {
    de::Config c;
    c.title = "Aurora Orrery";
    c.version = "1.0";
    c.binaryName = "aurora_orrery";
    c.defaultBpm = 128.0;
    c.musicFiles = musiccat::playlist();
    c.defaultTrack = 3; // Wireframe Pulse: CC0, 128 BPM, authored for the pulsing wire show.
    c.logoShow = false;
    c.fxAmount = .78f;
    return c;
  }

  std::string usage() const override {
    return "  Left/Right      Orbit the camera around the armillary\n"
           "  R               Re-centre the camera\n"
           "  Q               Quit the Orrery\n";
  }

  bool update(const de::FrameInfo& f, const de::Input& input, de::Frame& out) override {
    if (input.pressed(de::Key::Left)) orbit_ -= .14f;
    if (input.pressed(de::Key::Right)) orbit_ += .14f;
    if (input.pressed(de::Key::R)) orbit_ = 0.f;
    if (input.pressed(de::Key::Q)) return false;

    // The Orrery has a compact mesh, so update its articulated rings at 60 Hz
    // for smooth motion. The renderer reuses the immutable GPU buffer between
    // updates and applies the beat ripple in its tessellation shader.
    constexpr double updateHz=60.0;
    const uint64_t tick = uint64_t(std::floor(std::max(0.0, f.effectTime) * updateHz));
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
    out.wireStyle = 4;
    out.travelers = false;
    // Low-amplitude GPU ribbon deformation swells on detected attacks while
    // preserving the mechanical silhouette between beats.
    out.gpuWave[0] = .012f + .062f * f.beat.pulse;
    out.gpuWave[1] = 2.7f;
    out.gpuWave[2] = .85f;

    const float yaw = float(f.effectTime) * .12f + orbit_;
    const float pitch = .16f * std::sin(float(f.effectTime) * .19f);
    const float cy = std::cos(yaw), sy = std::sin(yaw), cp = std::cos(pitch), sp = std::sin(pitch);
    const float inverse[9] = {cy, 0, -sy, sp * sy, cp, sp * cy, cp * sy, -sp, cp * cy};
    std::copy(inverse, inverse + 9, out.modelTransform);
    out.ticker = "AURORA ORRERY  /  GYROGLASS ARMILLARY  /  COUNTER-ROTATING WORLDS";
    if (!f.musicPath.empty()) out.ticker += "  /  " + musiccat::credit(f.musicPath);
    return true;
  }

private:
  std::shared_ptr<const Mesh3> mesh_;
  uint64_t tick_ = ~uint64_t(0);
  float orbit_ = 0.f;
};
} // namespace

int main(int argc, char** argv) {
  AuroraOrrery demo;
  return de::run(demo, argc, argv);
}
