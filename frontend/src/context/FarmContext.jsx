import React, { createContext, useState, useEffect, useContext, useCallback } from 'react';
import API from '../services/api';
import { useAuth } from './AuthContext';
import { queueMutation, isOfflineOrNetworkFailure } from '../utils/offlineOutbox';

const FarmContext = createContext(null);

export const FarmProvider = ({ children }) => {
  const { user, updateProfile } = useAuth();
  const [farms, setFarms] = useState(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const cached = localStorage.getItem('agrishield_cached_farms');
        return cached ? JSON.parse(cached) : [];
      }
    } catch (_) { }
    return [];
  });
  const [archivedFarms, setArchivedFarms] = useState([]);
  const [activeFarm, setActiveFarmState] = useState(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const cachedActive = localStorage.getItem('agrishield_cached_active_farm');
        return cachedActive ? JSON.parse(cachedActive) : null;
      }
    } catch (_) { }
    return null;
  });
  const [loading, setLoading] = useState(false);
  const userId = user?.id || user?._id;
  const isFetchingRef = React.useRef(false);

  const refreshFarms = useCallback(async () => {
    if (!userId) {
      setFarms([]);
      setActiveFarmState(null);
      return;
    }
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setLoading(true);
    try {
      // Parallel fetch all farms, archived farms, and active farm
      const [listRes, archivedRes, activeRes] = await Promise.all([
        API.get('/api/farms').catch(err => {
          console.warn('/api/farms fetch warning:', err?.message);
          return { data: [] };
        }),
        API.get('/api/farms/archived').catch(err => {
          console.warn('/api/farms/archived fetch warning:', err?.message);
          return { data: [] };
        }),
        API.get('/api/farms/current').catch(err => {
          console.warn('/api/farms/current fetch warning:', err?.message);
          return { data: null };
        })
      ]);

      const farmList = Array.isArray(listRes?.data) ? listRes.data : [];
      const archivedList = Array.isArray(archivedRes?.data) ? archivedRes.data : [];
      let currentActive = activeRes?.data || null;

      // Check if localStorage has active farm ID
      const savedActiveId = typeof localStorage !== 'undefined' ? localStorage.getItem('agrishield_active_farm_id') : null;
      if (savedActiveId && farmList.length > 0) {
        const found = farmList.find(f => String(f.id || f._id) === String(savedActiveId));
        if (found) {
          currentActive = found;
        }
      }

      // Smart Fallback: if activeFarm is null or not found, but farms exist, select the first farm
      if (!currentActive && farmList.length > 0) {
        currentActive = farmList[0];
        const primaryId = currentActive.id || currentActive._id;
        if (primaryId) {
          API.post(`/api/farms/${primaryId}/select`).catch(() => { });
        }
      }

      if (farmList.length > 0) {
        setFarms(farmList);
        try {
          localStorage.setItem('agrishield_cached_farms', JSON.stringify(farmList));
        } catch (_) { }
      } else {
        // If fetch returned empty (e.g. offline field mode), hydrate from local cache
        try {
          const cached = localStorage.getItem('agrishield_cached_farms');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setFarms(parsed);
              if (!currentActive) currentActive = parsed[0];
            }
          }
        } catch (_) { }
      }

      setArchivedFarms(archivedList);
      if (currentActive) {
        setActiveFarmState(currentActive);
        try {
          localStorage.setItem('agrishield_cached_active_farm', JSON.stringify(currentActive));
          localStorage.setItem('agrishield_active_farm_id', String(currentActive.id || currentActive._id));
        } catch (_) { }
      }
    } catch (error) {
      console.error("Error refreshing farms context:", error);
      // Retain offline cached farms so UI never blanks out
      try {
        const cached = localStorage.getItem('agrishield_cached_farms');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setFarms(parsed);
          }
        }
      } catch (_) { }
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, [userId]);

  // Load farms once when user shifts
  useEffect(() => {
    if (userId) {
      refreshFarms();
    }
  }, [userId, refreshFarms]);

  const selectActiveFarm = async (farmId) => {
    setLoading(true);
    const applySelectedFarmLocally = async () => {
      const farmDoc = farms.find(f => (f.id === farmId || f._id === farmId));
      if (farmDoc) {
        setActiveFarmState(farmDoc);
        try {
          localStorage.setItem('agrishield_active_farm_id', String(farmId));
          localStorage.setItem('agrishield_cached_active_farm', JSON.stringify(farmDoc));
          window.dispatchEvent(new CustomEvent('agrishield-active-farm-changed', { detail: farmDoc }));
        } catch (_) { }
        if (user && !user.farm_profile_completed) {
          await updateProfile({ farm_profile_completed: true, active_farm_id: farmId });
        }
      }
      return farmDoc;
    };

    try {
      if (isOfflineOrNetworkFailure()) {
        await queueMutation({
          type: 'FARM_SELECT',
          endpoint: `/api/farms/${farmId}/select`,
          method: 'POST',
          headers: { 'Idempotency-Key': `idemp_farm_select_${farmId}` }
        }).catch(() => {});
        return await applySelectedFarmLocally();
      }
      const res = await API.post(`/api/farms/${farmId}/select`);
      await applySelectedFarmLocally();
      return res.data;
    } catch (error) {
      if (isOfflineOrNetworkFailure(error)) {
        await queueMutation({
          type: 'FARM_SELECT',
          endpoint: `/api/farms/${farmId}/select`,
          method: 'POST',
          headers: { 'Idempotency-Key': `idemp_farm_select_${farmId}` }
        }).catch(() => {});
        return await applySelectedFarmLocally();
      }
      console.error("Error setting active farm:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const createFarm = async (farmData) => {
    setLoading(true);
    try {
      const res = await API.post('/api/farms', farmData);
      const newFarm = res.data;
      setFarms(prev => [...prev, newFarm]);
      setActiveFarmState(newFarm);

      // Update user auth profile context
      if (user) {
        await updateProfile({ farm_profile_completed: true, active_farm_id: newFarm.id || newFarm._id });
      }
      return newFarm;
    } catch (error) {
      console.error("Error creating farm:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const updateFarm = async (farmId, farmData) => {
    setLoading(true);
    const applyFarmUpdateLocally = (updatedFarm) => {
      setFarms(prev => {
        const nextFarms = prev.map(f => (f.id === farmId || f._id === farmId) ? updatedFarm : f);
        try {
          localStorage.setItem('agrishield_cached_farms', JSON.stringify(nextFarms));
        } catch (_) { }
        return nextFarms;
      });
      if (activeFarm && (activeFarm.id === farmId || activeFarm._id === farmId)) {
        setActiveFarmState(updatedFarm);
        try {
          localStorage.setItem('agrishield_active_farm_id', String(farmId));
          localStorage.setItem('agrishield_cached_active_farm', JSON.stringify(updatedFarm));
          window.dispatchEvent(new CustomEvent('agrishield-active-farm-changed', { detail: updatedFarm }));
        } catch (_) { }
      }
      return updatedFarm;
    };

    try {
      if (isOfflineOrNetworkFailure()) {
        const existing = farms.find(f => f.id === farmId || f._id === farmId) || activeFarm || { id: farmId };
        const optimisticFarm = { ...existing, ...farmData };
        await queueMutation({
          type: 'FARM_UPDATE',
          endpoint: `/api/farms/${farmId}`,
          method: 'PUT',
          payload: farmData,
          headers: { 'Idempotency-Key': `idemp_farm_update_${farmId}_${Date.now()}` }
        }).catch(() => {});
        return applyFarmUpdateLocally(optimisticFarm);
      }
      const res = await API.put(`/api/farms/${farmId}`, farmData);
      return applyFarmUpdateLocally(res.data);
    } catch (error) {
      if (isOfflineOrNetworkFailure(error)) {
        const existing = farms.find(f => f.id === farmId || f._id === farmId) || activeFarm || { id: farmId };
        const optimisticFarm = { ...existing, ...farmData };
        await queueMutation({
          type: 'FARM_UPDATE',
          endpoint: `/api/farms/${farmId}`,
          method: 'PUT',
          payload: farmData,
          headers: { 'Idempotency-Key': `idemp_farm_update_${farmId}_${Date.now()}` }
        }).catch(() => {});
        return applyFarmUpdateLocally(optimisticFarm);
      }
      console.error("Error updating farm:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const deleteFarm = async (farmId) => {
    setLoading(true);
    const applyFarmDeleteLocally = async () => {
      const remaining = farms.filter(f => f.id !== farmId && f._id !== farmId);
      setFarms(remaining);
      try {
        localStorage.setItem('agrishield_cached_farms', JSON.stringify(remaining));
      } catch (_) { }

      if (activeFarm && (activeFarm.id === farmId || activeFarm._id === farmId)) {
        if (remaining.length > 0) {
          setActiveFarmState(remaining[0]);
          try {
            localStorage.setItem('agrishield_cached_active_farm', JSON.stringify(remaining[0]));
          } catch (_) { }
          if (user) {
            await updateProfile({ active_farm_id: remaining[0].id || remaining[0]._id });
          }
        } else {
          setActiveFarmState(null);
          try {
            localStorage.removeItem('agrishield_cached_active_farm');
          } catch (_) { }
          if (user) {
            await updateProfile({ active_farm_id: null, farm_profile_completed: false });
          }
        }
      }
    };

    try {
      if (isOfflineOrNetworkFailure()) {
        await queueMutation({
          type: 'FARM_DELETE',
          endpoint: `/api/farms/${farmId}`,
          method: 'DELETE',
          headers: { 'Idempotency-Key': `idemp_farm_delete_${farmId}` }
        }).catch(() => {});
        await applyFarmDeleteLocally();
        return;
      }
      await API.delete(`/api/farms/${farmId}`);
      await applyFarmDeleteLocally();
      await refreshFarms();
    } catch (error) {
      if (isOfflineOrNetworkFailure(error)) {
        await queueMutation({
          type: 'FARM_DELETE',
          endpoint: `/api/farms/${farmId}`,
          method: 'DELETE',
          headers: { 'Idempotency-Key': `idemp_farm_delete_${farmId}` }
        }).catch(() => {});
        await applyFarmDeleteLocally();
        return;
      }
      console.error("Error deleting farm:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const unarchiveFarm = async (farmId) => {
    setLoading(true);
    try {
      await API.post(`/api/farms/${farmId}/unarchive`);
      await refreshFarms();
      return true;
    } catch (error) {
      console.error("Error unarchiving farm:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const profileCompleted = !!(user && user.farm_profile_completed);

  return (
    <FarmContext.Provider value={{
      farms,
      archivedFarms,
      activeFarm,
      loading,
      profileCompleted,
      refreshFarms,
      setActiveFarm: selectActiveFarm,
      createFarm,
      updateFarm,
      deleteFarm,
      unarchiveFarm
    }}>
      {children}
    </FarmContext.Provider>
  );
};

export const useFarm = () => {
  const context = useContext(FarmContext);
  if (!context) {
    return { farms: [], activeFarm: null, loading: false, refreshFarms: () => { }, selectActiveFarm: () => { } };
  }
  return context;
};
