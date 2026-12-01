package com.connectylon.demo.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.connectylon.demo.model.Empresa;

public interface EmpresaRepository
        extends JpaRepository<Empresa, Long> {

}