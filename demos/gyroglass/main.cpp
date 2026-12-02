// Aurora Orrery: a silent, standalone presentation of the Gyroglass model.
#include "Engine.hpp"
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
    c.defaultBpm = 112.0;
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

    // Rebuild at the model's 24 Hz cadence and share the immutable mesh with
    // the engine so unchanged frames do not upload the same vertices again.
    const uint64_t tick = uint64_t(std::floor(std::max(0.0, f.effectTime) * 24.0));
    if (!mesh_ || tick != tick_) {
      mesh_ = std::make_shared<Mesh3>(geo::gyroglassOrrery(float(tick) / 24.f));
      tick_ = tick;
    }
    out.retainedMesh = mesh_;
    out.revision = tick_ + 1;
    out.sceneIndex = 75;
    out.scale = 1.08f + .035f * f.sync.pulse;
    out.lineWidth = 1.55f + .4f * f.sync.pulse;
    out.fxAmount = .78f;
    out.wireStyle = 4;
    out.travelers = false;

    const float yaw = float(f.effectTime) * .12f + orbit_;
    const float pitch = .16f * std::sin(float(f.effectTime) * .19f);
    const float cy = std::cos(yaw), sy = std::sin(yaw), cp = std::cos(pitch), sp = std::sin(pitch);
    const float inverse[9] = {cy, 0, -sy, sp * sy, cp, sp * cy, cp * sy, -sp, cp * cy};
    std::copy(inverse, inverse + 9, out.modelTransform);
    out.ticker = "AURORA ORRERY  /  GYROGLASS ARMILLARY  /  COUNTER-ROTATING WORLDS";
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
