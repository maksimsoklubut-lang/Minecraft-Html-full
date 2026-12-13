const foodPoints = new Map([
  [65, 4], // Apple
  [76, 5], // Bread
  [86, 3], // Carrot
  [87, 1], // Potato
  [88, 5], // Baked potato
  [90, 8] // Vegetable stew
])

export function nutrition(id) {
  return foodPoints.get(id) ?? 0
}

export function newVitals() {
  return { health: 20, hunger: 20, air: 10 }
}

export class Vitals {
  constructor(vitals) {
    this.state = vitals
    // Save this separately with the player's position to resume a fall.
    this.peakY = null
    this.rising = false
    this.drowning = 0
    this.starving = 0
    this.recovery = 0
    this.cause = null
  }

  eat(id) {
    const food = nutrition(id)
    const v = this.state
    if (!food || v.hunger >= 20 || !v.health) return false
    v.hunger = Math.min(20, v.hunger + food)
    this.starving = 0
    return true
  }

  // Call once per mined block rather than once per frame of mining.
  activity() {
    this.state.hunger = Math.max(0, this.state.hunger - 0.025)
  }

  damage(amount, cause) {
    const v = this.state
    v.health = Math.max(0, v.health - amount)
    this.recovery = 0
    if (!v.health) this.cause = cause
  }

  update(dt, player, input) {
    const v = this.state
    if (!v.health) return this.cause || 'You died.'
    if (!(dt > 0)) return null

    const { y, vy, grounded, flying, underwater, wet } = player
    const jumping = input.jump && vy > 0 && !this.rising && !wet && !flying
    this.rising = vy > 0
    if (wet || underwater || flying) {
      this.peakY = null
    } else {
      this.peakY = Math.max(this.peakY ?? y, y)
      // Physics can land and take off again in one frame with jump held.
      // Ground surfaces have integer heights, so recover the contact level.
      if (grounded || jumping) {
        const height = this.peakY - (jumping ? Math.floor(y) : y)
        const loss = Math.round(height) - 3
        if (loss > 0) this.damage(loss, 'You fell too far.')
        if (this.cause) return this.cause
        this.peakY = y
      }
    }

    if (underwater) {
      // Only the fraction of this tick spent without air counts as drowning.
      this.drowning += Math.max(0, dt - v.air)
      v.air = Math.max(0, v.air - dt)
      if (this.drowning >= 1 - 1e-8) {
        this.drowning -= 1
        this.damage(2, 'You ran out of air.')
        if (this.cause) return this.cause
      }
    } else {
      v.air = Math.min(10, v.air + dt * 4)
      this.drowning = 0
    }

    const sprinting =
      input.sprint && !input.down && !wet && !flying && Math.hypot(player.vx, player.vz) > 0.5
    const effort = dt * (sprinting ? 0.05 : 0.01) + (jumping ? 0.08 : 0)
    v.hunger = Math.max(0, v.hunger - effort)

    this.starving = v.hunger === 0 ? this.starving + dt : 0
    if (this.starving >= 5 - 1e-8) {
      this.starving -= 5
      this.damage(1, 'You starved.')
    }
    const canHeal = v.health < 20 && v.hunger >= 16 && !underwater
    this.recovery = canHeal ? this.recovery + dt : 0
    if (this.recovery >= 4 - 1e-8) {
      this.recovery -= 4
      v.health = Math.min(20, v.health + 1)
      v.hunger -= 0.35
    }
    return this.cause
  }
}
