/**
 * Lightweight Entity-Component-System (ECS) & StateMachine helper.
 */

export class StateMachine {
  constructor(initialState = 'idle', states = {}) {
    this.current = initialState;
    this.states = states;
    this.timer = 0;
  }

  transition(nextState, context = null) {
    if (this.current === nextState) return;
    const prev = this.states[this.current];
    if (prev && prev.onExit) prev.onExit(context);
    this.current = nextState;
    this.timer = 0;
    const next = this.states[nextState];
    if (next && next.onEnter) next.onEnter(context);
  }

  update(dt, context = null) {
    this.timer += dt;
    const st = this.states[this.current];
    if (st && st.onUpdate) st.onUpdate(dt, context);
  }
}

export class ECSWorld {
  constructor() {
    this._nextId = 1;
    this.entities = new Map();
    this.systems = [];
  }

  createEntity(tag = 'entity') {
    const id = this._nextId++;
    const entity = { id, tag, active: true, components: new Map() };
    this.entities.set(id, entity);
    return entity;
  }

  addComponent(entity, name, data) {
    entity.components.set(name, data);
    return data;
  }

  getComponent(entity, name) {
    return entity.components.get(name);
  }

  hasComponent(entity, name) {
    return entity.components.has(name);
  }

  removeEntity(entityOrId) {
    const id = typeof entityOrId === 'number' ? entityOrId : entityOrId.id;
    this.entities.delete(id);
  }

  query(...componentNames) {
    const out = [];
    for (const ent of this.entities.values()) {
      if (!ent.active) continue;
      let ok = true;
      for (let i = 0; i < componentNames.length; i++) {
        if (!ent.components.has(componentNames[i])) {
          ok = false;
          break;
        }
      }
      if (ok) out.push(ent);
    }
    return out;
  }

  addSystem(system) {
    this.systems.push(system);
  }

  update(dt, context) {
    for (let i = 0; i < this.systems.length; i++) {
      this.systems[i].update(dt, this, context);
    }
  }
}
